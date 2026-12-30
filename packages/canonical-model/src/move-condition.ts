import { z } from 'zod';

import { mergedSteps, stepsOfMove } from './merged-steps.js';
import {
  active,
  RECORD_FACTS,
  rows,
  target,
  type Json,
} from './record-fact.js';
import { compiledStays, staysProblem } from './record-stays.js';
import { issuesOf, issueWaitProblem } from './field-changed.js';

export {
  isBookedType,
  isClockedType,
  lineAnswersOf,
  linkedStateSource,
  takenBillingOf,
  takeOperationOf,
  type LineAnswers,
} from './record-fact.js';

/**
 * BOOKING-EDGES-1 (N8): what the owner wants looked at before a lifecycle
 * move, and whether the move is then refused or the person only warned:
 * - `linkedIn`: the record this one links to is in one of the named states
 *   (a record that links to none passes: there is nothing to wait for);
 * - `notBooked`: no booking of this record is held, confirmed or in use; with
 *   `nobodyHas` (SELL-HOME-1) nothing else has it either; a person who is
 *   clocked in on something has it, but nobody has that person;
 * - `linesIn` (GREEN-TAG-1): every line of a line table, or every line marked
 *   by a yes/no field, has one of the named answers in a choice field;
 * - `partsTaken` (GREEN-TAG-1): what the lines ask for was taken from stock;
 * - `clocksStopped` (GREEN-TAG-1): nobody is clocked in on this record;
 * - `linkedHereIn` (FACTS-1): every record that links to this one is in one of
 *   the named states;
 * - `partsBack` (JOB-RIGHT-1): nothing its slips took is still out;
 * - `partsBilled` (JOB-RIGHT-1): nothing its slips took and that is still out is
 *   missing from an issued invoice;
 * - `countedInFull` (FACTS-1): nothing is left of what a count of the record's
 *   lines measures;
 * - `creditLimit` (CREDIT-LIMIT-2): what the customer owes, what is agreed and
 *   not billed, and this record stay within the customer's credit limit;
 * - `linkedActive`, `linksAgree` (SMALL-GAPS-275): the linked record is still
 *   there, and two links lead to the same record (`linked-record-facts.ts`);
 * - `textGiven` (FORM-GAPS-1): a text of the record itself is filled in, such
 *   as a reason, or a number of it, such as a price. It belongs to the one
 *   action that asks for it;
 * - `hasLine` (JOB-GAPS-276): a named list of the record has at least one line;
 * - `bankMatched` (BANK-MATCH-1): the bank showed what linked records booked;
 * - `billsPaid` (GOING-OUT-1): what its bills still owe is paid, or held for it;
 * - `unchangedFor` (PAY-FILE-1): a field of it, or of a linked record, was not
 *   changed in the last so many days (`field-changed.ts`).
 *
 * It sits on the move, beside `cancels` and its linked step, and the single
 * state writer decides it under the record's lock for every route. The older
 * guard rule (`guardMove` without these choices) is unchanged.
 */

/** A lower runtime would let a refused move through. Operation family; next
 * above the base's top, renumbered at merge. */
export const MOVE_CONDITION_OPERATION_READER = 186;
/** GREEN-TAG-1: the three conditions on the record's own lines, parts and
 * clocks; a runtime that cannot read them refuses the catalog. */
export const OWN_WORK_CONDITION_OPERATION_READER = 189;
/** FACTS-1: the records that link here, and a count of the lines. */
export const RECORD_FACT_OPERATION_READER = 190;
/** FORM-GAPS-1: a text one action asks for. Provisional: renumbered at merge. */
export const GIVEN_TEXT_OPERATION_READER = 202;

/** JOB-RIGHT-1: what was taken from stock is back, or billed. */
export const PARTS_SETTLED_OPERATION_READER = 218;
/** CREDIT-LIMIT-2: a move stops at the customer's credit limit. Provisional:
 * renumbered at merge. */
export const CREDIT_LIMIT_OPERATION_READER = 221;
/** SELL-HOME-1: a move stops while anything has the record. Provisional:
 * renumbered at merge. */
export const NOBODY_HAS_OPERATION_READER = 251;

/** GOING-OUT-1: a move stops until its record is paid. Provisional: renumbered
 * at merge. */
export const BILLS_PAID_OPERATION_READER = 278;

/** JOB-GAPS-276: a named list has a line. Provisional: renumbered at merge. */
export const HAS_LINE_OPERATION_READER = 246;

/** BANK-MATCH-1: a move stops until the bank showed the money of its record.
 * Provisional: renumbered at merge. */
export const BANK_MATCHED_OPERATION_READER = 314;

/** BILL-FIRST-1: no other record says the same. Provisional: renumbered at
 * merge. */
export const NO_OTHER_OPERATION_READER = 289;

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const otherwise = z.enum(['refuse', 'warn']);
/** SELL-HOME-1: by which slip the stock of a thing that is also stock leaves. */
export const StockLeaves = z.enum(['sale', 'adjustment']);
const notBooked = z.strictObject({
  kind: z.literal('notBooked'),
  /** SELL-HOME-1: nor has anything else it now, such as a check or a repair. */
  nobodyHas: z.literal(true).optional(),
  /** Only beside `nobodyHas`; absent, the company has not said. */
  stockLeaves: StockLeaves.optional(),
  otherwise,
});
export const MAX_MOVE_CONDITIONS = 4;
/** PAY-FILE-1: how far back `unchangedFor` looks at most. */
export const MOST_DAYS_UNCHANGED = 365;
/** The facts that may stand on the act by which an engine issues a document. */
export const STANDS_ON_ISSUE: ReadonlySet<string> = new Set(['unchangedFor']);

export const MoveConditionDefinition = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('linkedIn'),
    /** A single stored link of the move's record type. */
    relationId: id,
    /** States of the linked record type. */
    stateIds: z.array(id).min(1).max(12),
    otherwise,
  }),
  notBooked,
  z.strictObject({
    kind: z.literal('linesIn'),
    /** The line table's link to this record. */
    relationId: id,
    /** Only the lines whose yes/no field is yes; absent, every line. */
    whenFieldId: id.optional(),
    /** A choice field of the lines, and the answers that will do. */
    fieldId: id,
    values: z.array(id).min(1).max(12),
    /** A record without any line passes; absent, it does not. */
    whenNone: z.literal('allow').optional(),
    /** EVERY-LINKED-1: and it stays so while the record is finished. */
    stays: z.literal(true).optional(),
    otherwise,
  }),
  z.strictObject({ kind: z.literal('partsTaken'), otherwise }),
  /** BILL-FIRST-1: no other record of the type and company says the same in
   * these texts, dates and links while it is in one of these stages. */
  z.strictObject({
    kind: z.literal('noOther'),
    fieldIds: z.array(id).max(4),
    relationIds: z.array(id).max(4),
    /** The stages of the type in which another one counts. */
    stateIds: z.array(id).min(1).max(12),
    otherwise: z.literal('refuse'),
  }),
  z.strictObject({ kind: z.literal('clocksStopped'), otherwise }),
  z.strictObject({ kind: z.literal('partsBack'), otherwise }),
  z.strictObject({ kind: z.literal('partsBilled'), otherwise }),
  z.strictObject({
    kind: z.literal('linkedHereIn'),
    /** The other record type's single stored link to this one. */
    relationId: id,
    /** PARTS-BY-SECTION-1: the link is one of lines, and the states are those
     * of the record each stands on. */
    throughLines: z.literal(true).optional(),
    /** States of that other type. */
    stateIds: z.array(id).min(1).max(12),
    /** A record nothing links to passes; absent, it does not. */
    whenNone: z.literal('allow').optional(),
    /** EVERY-LINKED-1: and it stays so while the record is finished. */
    stays: z.literal(true).optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('countedInFull'),
    /** The count: a progress measure over a line table of the record. */
    measureId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('textGiven'),
    /** A text field of the move's own record. */
    fieldId: id,
    otherwise: z.literal('refuse'),
  }),
  z.strictObject({
    kind: z.literal('linkedActive'),
    /** A single stored link of the move's record type. */
    relationId: id,
    /** And one of its lines has all of these answers. */
    line: z
      .strictObject({
        relationId: id,
        answers: z
          .array(z.strictObject({ fieldId: id, value: id }))
          .min(1)
          .max(4),
      })
      .optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('linksAgree'),
    /** The link to the record in between, the link that one has, and this
     * record's own link to the same record type. */
    relationId: id,
    theirRelationId: id,
    ownRelationId: id,
    /** And at every save that sets or changes one of its two links. */
    saves: z.literal(true).optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('bankMatched'),
    /** The link to what books the money, or its link to this record. */
    relationId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('hasLine'),
    /** The line table's link to this record. */
    relationId: id,
    otherwise,
  }),
  /** PAY-FILE-1: a field was not changed in the last so many days. */
  z.strictObject({
    kind: z.literal('unchangedFor'),
    /** The link to the record it stands on; absent, the record itself. */
    relationId: id.optional(),
    /** A typed field, or a link, of that record. */
    fieldId: id,
    days: z.int().min(1).max(MOST_DAYS_UNCHANGED),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('creditLimit'),
    /** The record's link to its customer, and the customer's limit. */
    relationId: id,
    limitFieldId: id,
    /** A money field of the record, or of the lines with this link to it. */
    amount: z.strictObject({ fieldId: id, relationId: id.optional() }),
    /** The stages in which a record counts as agreed work. */
    agreedStateIds: z.array(id).min(1).max(12),
    /** `warn` only on the action that lets a record through. */
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('billsPaid'),
    /** So many percent of what was billed; absent, all of it. */
    share: z.string().max(8).optional(),
    /** The kinds of held money (record types) that count; absent, none. */
    held: z.array(id).min(1).max(64).optional(),
    /** Asked again when a booking of it is handed over or its stock leaves. */
    atOut: z.literal(true).optional(),
    /** `warn` only on the action that lets a record through. */
    otherwise,
  }),
]);
export type MoveConditionDefinition = z.infer<typeof MoveConditionDefinition>;

/** The stages of the record in which it stays so (`record-stays.ts`). */
const compiledStaysSchema = z.strictObject({
  stateFieldId: id,
  stateIds: z.array(id).min(1).max(100),
});
/** What a line's part is worth: the price its billing button names. */
const partsPrice = z.strictObject({
  priceFieldId: id,
  currency: z.union([
    z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
    z.strictObject({ fieldId: id }),
  ]),
});
const creditCurrency = z.union([
  z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
  z.strictObject({ fieldId: id }),
]);
/** SMALL-GAPS-275: one link, what it is called, and what names its record: who
 * may read it through `readQueryId` may be told. */
const linkedName = z.strictObject({
  relationId: id,
  entityId: id,
  words: z.string().min(1).max(200),
  nameFieldId: id.optional(),
  readQueryId: id,
});
export type LinkedName = z.infer<typeof linkedName>;
/** The compiled condition a move's catalog effect carries. */
export const CompiledMoveCondition = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('linkedIn'),
    relationId: id,
    targetEntityId: id,
    targetStateFieldId: id,
    stateIds: z.array(id).min(1).max(12),
    /** The linked type's own get: who may read it may be told its name. */
    readQueryId: id,
    otherwise,
  }),
  notBooked,
  z.strictObject({
    kind: z.literal('linesIn'),
    relationId: id,
    lineEntityId: id,
    /** What names a line in the refusal: its number and its text. */
    numberFieldId: id.optional(),
    titleFieldId: id.optional(),
    whenFieldId: id.optional(),
    fieldId: id,
    fieldLabel: z.string().min(1).max(120),
    values: z.array(id).min(1).max(12),
    /** Every answer of the field, for the sentence. */
    options: z
      .array(z.strictObject({ id, label: z.string().min(1).max(120) }))
      .min(1)
      .max(200),
    whenNone: z.literal('allow').optional(),
    stays: compiledStaysSchema.optional(),
    /** The lines' own get: who may read it may be told a line's name. */
    readQueryId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('partsTaken'),
    /** The "take from stock" operation whose lines are asked about. */
    takeOperationId: id,
    otherwise,
  }),
  z.strictObject({ kind: z.literal('clocksStopped'), otherwise }),
  z.strictObject({
    kind: z.literal('partsBack'),
    /** The "take from stock" operation whose slips are asked about. */
    takeOperationId: id,
    /** Absent where nothing bills them, so no price is known. */
    price: partsPrice.optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('partsBilled'),
    takeOperationId: id,
    price: partsPrice,
    /** The gets of the invoice types they are billed on. */
    billReadQueryIds: z.array(id).min(1).max(16),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('linkedHereIn'),
    relationId: id,
    sourceEntityId: id,
    /** PARTS-BY-SECTION-1: the link is one of its lines'. */
    throughLines: z
      .strictObject({ lineEntityId: id, parentRelationId: id })
      .optional(),
    sourceStateFieldId: id,
    stateIds: z.array(id).min(1).max(12),
    whenNone: z.literal('allow').optional(),
    stays: compiledStaysSchema.optional(),
    /** The other type's own get: who may read it may be told its names. */
    readQueryId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('countedInFull'),
    /** The lines' link to this record. */
    relationId: id,
    lineEntityId: id,
    numberFieldId: id.optional(),
    /** The reader of what remains on one line, and every read it rests on. */
    remainingQueryId: id,
    readQueryIds: z.array(id).min(1).max(40),
    /** What counts the lines, for the sentence. */
    countedBy: z.string().min(1).max(200),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('textGiven'),
    fieldId: id,
    fieldLabel: z.string().min(1).max(120),
    otherwise: z.literal('refuse'),
  }),
  z.strictObject({
    kind: z.literal('linkedActive'),
    link: linkedName,
    line: z
      .strictObject({
        relationId: id,
        entityId: id,
        label: z.string().min(1).max(120),
        answers: z
          .array(
            z.strictObject({
              fieldId: id,
              value: id,
              /** "Role status is Active". */
              words: z.string().min(1).max(300),
            }),
          )
          .min(1)
          .max(4),
      })
      .optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('linksAgree'),
    entityId: id,
    through: linkedName,
    theirs: linkedName,
    own: linkedName,
    saves: z.literal(true).optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('noOther'),
    entityId: id,
    parts: z
      .array(
        z.strictObject({
          id,
          label: z.string().min(1).max(120),
          on: z.enum(['text', 'date', 'link']),
        }),
      )
      .min(1)
      .max(8),
    stateFieldId: id,
    stateIds: z.array(id).min(1).max(12),
    readQueryId: id,
    otherwise: z.literal('refuse'),
  }),
  z.strictObject({
    kind: z.literal('bankMatched'),
    relationId: id,
    entityId: id,
    label: z.string().min(1).max(200),
    here: z.boolean(),
    readQueryId: id,
    /** The stages from which no action leads to the one that posts: a record that
     * stands there with nothing in the books never will book. */
    over: z
      .strictObject({ stateFieldId: id, stateIds: z.array(id) })
      .optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('unchangedFor'),
    /** The record type the field stands on, and the link that leads there. */
    entityId: id,
    relationId: id.optional(),
    words: z.string().min(1).max(200),
    nameFieldId: id.optional(),
    fieldId: id,
    fieldLabel: z.string().min(1).max(200),
    days: z.int().min(1).max(MOST_DAYS_UNCHANGED),
    /** That type's own get: who may read it may be told who changed it. */
    readQueryId: id,
    permissionId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('hasLine'),
    relationId: id,
    lineEntityId: id,
    linesLabel: z.string().min(1).max(120),
    /** The lines' own get: who may read it may be told there is none. */
    readQueryId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('creditLimit'),
    relationId: id,
    customerEntityId: id,
    limitFieldId: id,
    limitCurrency: creditCurrency,
    /** The text a customer is known by, and the customer's own get. */
    customerNameFieldId: id.optional(),
    customerReadQueryId: id,
    /** Every record type whose agreed work counts, this one included. */
    works: z
      .array(
        z.strictObject({
          entityId: id,
          label: z.string().min(1).max(120),
          customerRelationId: id,
          stateFieldId: id,
          stateIds: z.array(id).min(1).max(12),
          amount: z.strictObject({
            fieldId: id,
            label: z.string().min(1).max(120),
            relationId: id.optional(),
            lineEntityId: id.optional(),
          }),
          /** STAGE-BILLS-1: which lines a total stands for, or never bills. */
          marks: z
            .strictObject({
              fieldId: id,
              agreed: z.array(id).max(12),
              extra: z.array(id).max(12),
              never: z.array(id).max(12),
            })
            .optional(),
          currency: creditCurrency,
          lines: z.array(z.strictObject({ relationId: id, entityId: id })),
          readQueryIds: z.array(id).min(1).max(2),
        }),
      )
      .min(1)
      .max(100),
    /** What the customer owes and what is held for them. */
    charges: z
      .array(
        z.strictObject({
          entityId: id,
          label: z.string().min(1).max(120),
          side: z.enum(['debit', 'credit']),
          customerRelationId: id,
          stateFieldId: id,
          draft: id,
          void: id,
          balanceFieldId: id,
          currencyFieldId: id,
          numberFieldId: id,
          lines: z.strictObject({ entityId: id, amountFieldId: id }).optional(),
          /** Absent where nobody can read the type: its figures stay hidden. */
          readQueryId: id.optional(),
        }),
      )
      .max(100),
    /** The built-in customer: its built-in invoices and orders count too. */
    builtIn: z
      .strictObject({ readQueryIds: z.array(id).min(1).max(2) })
      .optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('billsPaid'),
    share: z.string().max(8).optional(),
    /** The gets of the customer invoices, and of the money held for it. */
    billReadQueryIds: z.array(id).min(1).max(64),
    heldReadQueryIds: z.array(id).max(64),
    /** Every kind that can be held for it, and which of them count as paid. */
    held: z
      .array(
        z.strictObject({
          itemId: id,
          label: z.string().min(1).max(200),
          counts: z.literal(true).optional(),
        }),
      )
      .max(64),
    /** The stages a record that was let through stands in: not asked there. */
    atOut: z
      .strictObject({ letThroughStateIds: z.array(id).max(100) })
      .optional(),
    otherwise,
  }),
]);
export type CompiledMoveCondition = z.infer<typeof CompiledMoveCondition>;
export const CompiledMoveConditions = z
  .array(CompiledMoveCondition)
  .min(1)
  .max(MAX_MOVE_CONDITIONS);

const conditionsOf = (transition: Json) =>
  rows(transition, 'conditions') as unknown as MoveConditionDefinition[];

/** Presence is decided from the declaration, never from a floor. */
export const declaresMoveConditions = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) => conditionsOf(t).length > 0),
  );

/** GREEN-TAG-1: does any move look at the record's own lines, parts or clocks? */
export const declaresOwnWorkConditions = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) =>
          ['linesIn', 'partsTaken', 'clocksStopped'].includes(c.kind),
        ),
      ),
  );

/** JOB-RIGHT-1: does any move wait for parts to be back or billed? */
export const declaresPartsSettled = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) =>
          ['partsBack', 'partsBilled'].includes(c.kind),
        ),
      ),
  );

/** SELL-HOME-1: does any move wait until nothing has the record? */
export const declaresNobodyHas = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) => c.kind === 'notBooked' && c.nobodyHas),
      ),
  );

/** FACTS-1: does any move look at what links here, or at a count? */
export const declaresRecordFacts = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) =>
          ['linkedHereIn', 'countedInFull'].includes(c.kind),
        ),
      ),
  );

/** FORM-GAPS-1: does any move ask for a text of the record? */
export const declaresGivenText = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) => c.kind === 'textGiven'),
      ),
  );

/** BILL-FIRST-1: does any move look for another record that says the same? */
export const declaresNoOther = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) => c.kind === 'noOther'),
      ),
  );

/** JOB-GAPS-276: does any move ask for a line in a named list? */
export const declaresHasLine = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) => c.kind === 'hasLine'),
      ),
  );

/** BANK-MATCH-1: does any move wait for the bank? */
export const declaresBankMatched = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        conditionsOf(t).some((c) => c.kind === 'bankMatched'),
      ),
  );

/**
 * Why a declared condition cannot be decided, or null. `guardable` is the
 * compiler's census of machines only a person's generic move moves.
 */
export function moveConditionProblem(
  revision: unknown,
  guardable: ReadonlySet<string>,
  /** The record types a server writer makes; asked only for `stays`. */
  written: () => ReadonlySet<string> = () => new Set(),
): { readonly subject: string; readonly rule: string } | null {
  for (const machine of rows(revision, 'stateMachines').filter(active))
    for (const transition of rows(machine, 'transitions')) {
      const conditions = conditionsOf(transition);
      if (!conditions.length) continue;
      const subject = String(transition.transitionId);
      const entityId = target(machine.entity);
      const problem = (rule: string) => ({ subject, rule });
      if (
        conditions.length > MAX_MOVE_CONDITIONS ||
        new Set(
          conditions.map((c) =>
            c.kind === 'linkedIn' || c.kind === 'linkedHereIn'
              ? `${c.kind === 'linkedIn' ? '' : 'here:'}${c.relationId}:${c.otherwise}`
              : c.kind === 'linkedActive'
                ? `active:${c.relationId}`
                : c.kind === 'linksAgree'
                  ? `agree:${c.relationId}:${c.theirRelationId}:${c.ownRelationId}`
                  : c.kind === 'linesIn'
                    ? `${c.relationId}:${c.fieldId}`
                    : c.kind === 'countedInFull'
                      ? c.measureId
                      : c.kind === 'textGiven'
                        ? c.fieldId
                        : c.kind === 'hasLine'
                          ? `any:${c.relationId}`
                          : c.kind === 'bankMatched'
                            ? `bank:${c.relationId}`
                            : c.kind === 'unchangedFor'
                              ? `changed:${c.relationId ?? ''}:${c.fieldId}`
                              : c.kind,
          ),
        ).size !== conditions.length
      )
        return problem('a move states each thing to look at once');
      // PAY-FILE-1: an engine issues a document of its own; what may stand
      // there says so itself, and the engine asks it.
      const issue =
        issuesOf(revision).has(subject) &&
        conditions.every(({ kind }) => STANDS_ON_ISSUE.has(kind));
      const alone = issue ? issueWaitProblem(revision, entityId) : null;
      if (alone) return problem(alone);
      if (!issue && !guardable.has(String(machine.machineId)))
        return problem(
          'a move the system makes cannot wait for another record or a booking',
        );
      const operations = rows(revision, 'operations').filter(
        (op) =>
          active(op) &&
          target((op.effect as Json | undefined)?.transition) === subject,
      );
      if (operations.some((op) => op.confirmation !== 'humanRequired'))
        return problem('a move with a condition is confirmed by a person');
      for (const condition of conditions) {
        const wrong = RECORD_FACTS[condition.kind].problem(
          revision,
          entityId,
          condition as never,
        );
        if (wrong) return problem(wrong);
        const loose = staysProblem(
          revision,
          machine,
          transition,
          condition,
          guardable,
          written,
        );
        if (loose) return problem(loose);
      }
    }
  return null;
}

/**
 * Whether the move's own linked step brings the linked record into a wanted
 * state: it does what the condition asks for, so it cannot wait for it. Read
 * from the design as it stands, never when the rule is written: a step added
 * later is seen, and a step taken off brings the condition back.
 */
export function doneByOwnStep(
  revision: unknown,
  transition: unknown,
  condition: MoveConditionDefinition,
): boolean {
  if (condition.kind !== 'linkedIn') return false;
  return stepsOfMove(mergedSteps(revision), transition).some((step) => {
    if (
      step.operationKind !== 'move' ||
      // STEPS-1 (d): a step that may stay undone brings nothing about.
      step.whenRefused === 'goOn' ||
      // COMPANY-RULES-1: nor does one a rule may answer no to.
      step.rule !== undefined ||
      step.relationId !== condition.relationId
    )
      return false;
    const operation = rows(revision, 'operations').find(
      (op) => op.operationId === step.operationId,
    );
    const moved = target((operation?.effect as Json | undefined)?.transition);
    const to = rows(revision, 'stateMachines')
      .filter(active)
      .flatMap((machine) => rows(machine, 'transitions'))
      .find((one) => one.transitionId === moved)?.toState;
    return condition.stateIds.includes(target(to));
  });
}

/**
 * The link and the states a predicate asks for when the whole of it is "the
 * record this one links to is in one of these states"; null for any other.
 */
export function linkedStatesOf(predicate: unknown): {
  readonly relationId: string;
  readonly fieldId: string;
  readonly stateIds: string[];
} | null {
  const whole = predicate as Json | null | undefined;
  if (!whole) return null;
  const terms = whole.kind === 'any' ? rows(whole, 'terms') : [whole];
  let path: { relationId: string; fieldId: string } | null = null;
  const stateIds: string[] = [];
  for (const term of terms) {
    const left = term.left as Json | undefined;
    const right = term.right as Json | undefined;
    const scalar = right?.scalar as Json | undefined;
    const relationIds = left?.relationIds as unknown[] | undefined;
    if (
      term.kind !== 'comparison' ||
      term.operator !== 'equal' ||
      left?.kind !== 'path' ||
      relationIds?.length !== 1 ||
      !String(left.fieldId).includes(':derived_state_field.') ||
      right?.kind !== 'literal' ||
      scalar?.kind !== 'text'
    )
      return null;
    const here = {
      relationId: String(relationIds[0]),
      fieldId: String(left.fieldId),
    };
    if (
      path &&
      (path.relationId !== here.relationId || path.fieldId !== here.fieldId)
    )
      return null;
    path = here;
    stateIds.push(String(scalar.value));
  }
  return path && stateIds.length ? { ...path, stateIds } : null;
}

/** The compiled conditions of one move; undefined when it has none left to
 * wait for (one its own linked step fulfils is left out). */
export function compiledMoveConditions(
  revision: unknown,
  machine: { readonly entity: { readonly targetId: string } },
  transition: { readonly conditions?: unknown },
  /** FACTS-1: the package before the compiler lowers it, for the facts that
   * read its counts and read models; the older ones keep their source. */
  original: unknown = revision,
): CompiledMoveCondition[] | undefined {
  const conditions = conditionsOf(transition as Json).filter(
    (condition) => !doneByOwnStep(revision, transition, condition),
  );
  if (!conditions.length) return undefined;
  return conditions.flatMap((c) => {
    const compiled = RECORD_FACTS[c.kind].compile(
      [
        'linkedHereIn',
        'countedInFull',
        'partsBack',
        'partsBilled',
        'creditLimit',
        'billsPaid',
      ].includes(c.kind)
        ? original
        : revision,
      machine.entity.targetId,
      c as never,
    );
    return compiled
      ? [
          'stays' in c && c.stays
            ? { ...compiled, stays: compiledStays(machine, transition) }
            : compiled,
        ]
      : [];
  });
}

/** PAY-FILE-1: what an engine looks at before it issues a document, by the
 * operation that issues it. The engine makes the move, so its operation carries
 * the conditions and the record type they are asked of. */
export interface IssueConditions {
  readonly entityId: string;
  readonly conditions: readonly CompiledMoveCondition[];
}
export const CompiledIssueConditions = z.strictObject({
  entityId: id,
  conditions: z
    .array(CompiledMoveCondition)
    .min(1)
    .max(MAX_MOVE_CONDITIONS)
    .refine((all) => all.every(({ kind }) => STANDS_ON_ISSUE.has(kind))),
});
export function issueConditionsOf(
  revision: unknown,
  original: unknown = revision,
): ReadonlyMap<string, IssueConditions> {
  const issues = issuesOf(revision);
  const found = new Map<string, IssueConditions>();
  for (const machine of rows(revision, 'stateMachines').filter(active))
    for (const transition of rows(machine, 'transitions')) {
      const operationId = issues.get(String(transition.transitionId));
      const declared = conditionsOf(transition);
      if (!operationId || !declared.length) continue;
      const entityId = target(machine.entity);
      const conditions = compiledMoveConditions(
        revision,
        { entity: { targetId: entityId } },
        transition,
        original,
      );
      // One that is declared and not compiled would let the document through.
      if (conditions?.length !== declared.length)
        throw new Error(
          `a condition of ${String(transition.transitionId)} could not be compiled`,
        );
      found.set(operationId, { entityId, conditions });
    }
  return found;
}

/** One booking that waits, as a sentence may name it. */
export interface WaitingBooking {
  /** "Rental orders Rental 2", or null when the person may not read it. */
  readonly by: string | null;
  readonly state: 'hold' | 'confirmed' | 'inUse';
  readonly start: string;
  readonly end: string;
}
const BOOKING_WORDS = {
  hold: 'held',
  confirmed: 'confirmed',
  inUse: 'handed over',
} as const;
const either = (labels: readonly string[]) =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;

const comesBackLater = (others: string) =>
  `${others.charAt(0).toUpperCase()}${others.slice(1)}: it comes back when every one of them has let it go.`;
export const MOVE_CONDITION_SENTENCES = Object.freeze({
  /** The fact alone: what a warning says, and what a refusal starts with. */
  linked: (
    linkedType: string,
    title: string | null,
    state: string | null,
    wanted: readonly string[],
  ) =>
    title && state
      ? `${linkedType} ${title} is ${state}, not ${either(wanted)}.`
      : `The linked ${linkedType} is not ${either(wanted)}.`,
  booked: (subject: string, bookings: readonly WaitingBooking[]) => {
    const seen = bookings.filter((b) => b.by !== null);
    if (!seen.length)
      return `${subject} is booked. You cannot see which record booked it.`;
    const more = bookings.length - seen.length;
    return `${subject} is booked: ${seen
      .slice(0, 3)
      .map((b) => `${b.by!}, ${BOOKING_WORDS[b.state]}, ${b.start} to ${b.end}`)
      .join('; ')}${more || seen.length > 3 ? '; and more' : ''}.`;
  },
  /** SELL-HOME-1: everything that has it or booked it, each with its day; what
   * the person may not read is told as that, once. */
  notFree: (subject: string, seen: readonly string[], hidden: boolean) =>
    `${subject} is not free: ${[
      ...seen,
      ...(hidden
        ? ['a record that is not shown to you has it or booked it']
        : []),
    ].join('; ')}. Return it, or finish or cancel that first.`,
  hasIt: (by: string, since: string | null) =>
    `${by} has it${since ? ` since ${since}` : ''}`,
  /** The booking engine's own time out of service: said, never refused. */
  outOfService: (
    subject: string,
    times: readonly { readonly start: string; readonly end: string }[],
  ) =>
    `${subject} is recorded as out of service: ${times.map((one) => `${one.start} to ${one.end}`).join('; ')}.`,
  bookedIt: (one: WaitingBooking) =>
    `${one.by!}, ${BOOKING_WORDS[one.state]}, ${one.start} to ${one.end}`,
  /** GREEN-TAG-1: the record a step opens has what this one had. `others`: who
   * else still has it, in words (`stillHeldBy`). */
  passesOn: (opened: string, held: string, others: string | null) =>
    `The ${opened} record it opens then has ${held}, and this record no longer has it.${others ? ` ${comesBackLater(others)}` : ''}`,
  /** SERVICE-DUE-1: while one is open no second one is made. */
  openAlready: (opened: string, title: string | null) =>
    `It opens no other ${opened} record: ${title ? `${opened} ${title}` : `a ${opened} record`} is open already.`,
  openTakes: (opened: string, held: string) =>
    `That ${opened} record then has ${held}, and this record no longer has it.`,
  openLeaves: (opened: string, held: string, others: string | null) =>
    `This record no longer has ${held}, and the ${opened} record that is open already does not take it.${others ? ` ${comesBackLater(others)}` : ''}`,
  /** Its own step takes it, and somebody else has it too. */
  openKeeps: (opened: string, held: string, others: string | null) =>
    `This record then has ${held}, and the ${opened} record that is open already does not take it.${others ? ` ${comesBackLater(others)}` : ''}`,
  sharedWith: (opened: string, held: string, others: string | null) =>
    `The ${opened} record it opens takes ${held}, which is not free.${others ? ` ${comesBackLater(others)}` : ''}`,
  /** A cancelled or archived record lets go of what it has. */
  left: (heldType: string, title: string | null, state: string | null) =>
    `${title ? `${heldType} ${title}` : `The linked ${heldType}`} stays ${state ?? 'where it is'} and this record no longer has it. Unless another record has it too, somebody who may brings it back by hand.`,
  /** GREEN-TAG-1: the lines that do not have one of the wanted answers. */
  lines: (
    subject: string,
    field: string,
    wanted: readonly string[],
    unmet: readonly {
      /** The line in words, or null when the person may not read it. */
      readonly line: string | null;
      readonly answer: string | null;
    }[],
    /** The record has no line at all. */
    none: boolean,
  ) => {
    if (none) return `${subject} has no lines to answer.`;
    const named = unmet.slice(0, 5).map(({ line, answer }) => {
      const name = line ?? 'a line you cannot see';
      return answer === null
        ? `${name} has no ${field}`
        : `${name} is ${answer}`;
    });
    return `${named.join(', ')}${unmet.length > 5 ? `, and ${String(unmet.length - 5)} more` : ''}. ${field} must be ${either(wanted)}.`;
  },
  parts: (
    subject: string,
    lines: readonly {
      readonly number: string;
      readonly item: string | null;
      readonly outstanding: string;
      /** More was taken than the line asks for: it goes back. */
      readonly back: boolean;
    }[],
  ) =>
    `${subject} waits for its lines: ${lines
      .slice(0, 5)
      .map(
        (one) =>
          `line ${one.number}${one.item ? ` (${one.item})` : ''} has ${one.outstanding} ${one.back ? 'to put back' : 'not taken from stock'}`,
      )
      .join(', ')}${lines.length > 5 ? ', and more' : ''}.`,
  /** FACTS-1: the same, to a person who may not read the lines or the stock. */
  partsHidden: (subject: string) =>
    `${subject} waits for its lines: something is still to be taken from stock or put back. You cannot see which.`,
  /** JOB-RIGHT-1: what was taken and is still out, or on no issued invoice.
   * `number` is null for a line somebody took off since; `value` where no price
   * or currency is known. */
  partsOut: (
    subject: string,
    lines: readonly {
      readonly number: string | null;
      readonly item: string | null;
      readonly quantity: string;
      readonly value: string | null;
    }[],
    total: string | null,
    waiting: readonly string[],
    billing: boolean,
  ) =>
    [
      ...(lines.length
        ? [
            `${subject} ${billing ? 'has parts from stock that are on no issued invoice' : 'still has parts from stock'}: ${lines
              .slice(0, 5)
              .map(
                (one) =>
                  `${one.number ? `line ${one.number}` : 'a removed line'}${one.item ? ` (${one.item})` : ''} ${one.quantity}, ${one.value ?? 'without a price'}`,
              )
              .join(
                '; ',
              )}${lines.length > 5 ? `; and ${String(lines.length - 5)} more` : ''}.`,
            ...(total && lines.length > 1
              ? [`Together ${total} before tax.`]
              : []),
            billing
              ? 'Bill them and issue the invoice, or put them back.'
              : 'Put them back first.',
          ]
        : []),
      ...(waiting.length
        ? [
            `The slip ${waiting.slice(0, 3).join(', ')}${waiting.length > 3 ? ' and more' : ''} is waiting. Take or discard it.`,
          ]
        : []),
    ].join(' '),
  /** BILLED-STANDS-1: an agreed price covers the parts once it is billed. */
  agreedUnbilled: (subject: string, button: string) =>
    `${subject} has an agreed price that is on no issued invoice, and parts from stock that it covers. Press “${button}” and issue the invoice first.`,
  /** The same, to a person who may not read the lines, slips or invoices. */
  partsOutHidden: (subject: string, billing: boolean) =>
    billing
      ? `${subject} has something from stock that is not billed yet. You cannot see what.`
      : `${subject} still has something from stock. You cannot see what.`,
  linesHidden: (subject: string, field: string, wanted: readonly string[]) =>
    `${subject} waits for its lines, which you cannot see. ${field} must be ${either(wanted)}.`,
  /** `many` is null for a person who may not read the time on the record. */
  /** `where`: the record, or the lines of it (`clockedOn`). `many` is null
   * for a person who may not be told how many; `several` says no number. */
  clocks: (where: string, many: number | null | 'several') =>
    many === 1 || many === null
      ? `Someone is still clocked in on ${where}.`
      : many === 'several'
        ? `People are still clocked in on ${where}.`
        : `${String(many)} people are still clocked in on ${where}.`,
  /** FACTS-1: the records that link here and are in another state. `seen` is
   * null for a person who may not read them: then nothing about them is told. */
  linkedHere: (
    subject: string,
    linkedType: string,
    wanted: readonly string[],
    seen:
      | readonly { readonly title: string | null; readonly state: string }[]
      | null,
    /** How many more; null when there are some this person may not see. */
    more: number | null,
  ) =>
    seen === null
      ? `${subject} waits for something you cannot see.`
      : seen.length === 0
        ? `No ${linkedType} record links to ${subject} yet, and one that is ${either(wanted)} has to.`
        : `${seen.map((one) => `${linkedType} ${one.title ?? 'without a name'} is ${one.state}`).join(', ')}${more === null ? ', and there is more that you cannot see' : more ? `, and ${String(more)} more` : ''}. Every ${linkedType} record that links to ${subject} must be ${either(wanted)}.`,
  /** More than one action can hold still; only live ones are counted. */
  linkedHereMany: (
    subject: string,
    linkedType: string,
    many: number,
    most: number,
  ) =>
    `${String(many)} ${linkedType} records link to ${subject}, and one action can look at ${String(most)} at most. Archive those that are over.`,
  /** FACTS-1: the lines on which something is left to count. */
  counted: (
    subject: string,
    countedBy: string,
    lines: readonly {
      readonly number: string;
      readonly remaining: string;
      readonly unit: string;
    }[],
  ) =>
    `${subject} is not counted in full by ${countedBy}: ${lines
      .slice(0, 5)
      .map((one) => `line ${one.number} has ${one.remaining} ${one.unit} left`)
      .join(', ')}${lines.length > 5 ? ', and more' : ''}.`,
  /** Nothing to count at all is not "in full". */
  countedNone: (subject: string, countedBy: string) =>
    `${subject} has no line that ${countedBy} could count.`,
  /** What remains is read with the person's own rights, so without them it is
   * not known, and not known is never "nothing left". */
  countUnknown: (
    subject: string,
    may: boolean,
    /** The lines it is not known of; none when it is not known of any. */
    lines: readonly string[] = [],
  ) =>
    may
      ? `Whether everything on ${subject} is counted could not be worked out${lines.length ? `: line ${lines.slice(0, 5).join(', ')}${lines.length > 5 ? ' and more' : ''} has no quantity or no unit, or was counted in a way that is no longer used` : ''}.`
      : `You may not see everything that decides whether ${subject} is counted in full. Ask somebody who may.`,
  /** FORM-GAPS-1: the text this action asks for is not written yet. */
  textGiven: (subject: string, field: string) =>
    `“${field}” on ${subject} is empty. Write it there first.`,
  /** SMALL-GAPS-275: the linked record was archived or merged away. */
  linkedGone: (words: string, name: string | null) =>
    `${name ? `${words} ${name}` : `The ${words} of this record`} is no longer active: it was archived or merged into another one.`,
  /** SMALL-GAPS-275: it has no line with the answers the owner named. */
  linkedWithout: (
    words: string,
    name: string | null,
    line: string,
    answers: readonly string[],
  ) =>
    `${name ? `${words} ${name}` : `The ${words} of this record`} has no ${line} where ${answers.join(' and ')}.`,
  /** SMALL-GAPS-275: two links lead to two records, named where this person
   * may read them; `theirs` is `none` where the one in between names nobody. */
  linksDiffer: (
    through: { readonly words: string; readonly name: string | null },
    theirs: { readonly words: string; readonly name: string | null | 'none' },
    own: { readonly words: string; readonly name: string | null },
  ) =>
    through.name && theirs.name && own.name
      ? `${through.words} ${through.name} names ${theirs.name === 'none' ? 'nobody' : theirs.name} as ${theirs.words}, and this record names ${own.name} as ${own.words}.`
      : `The ${theirs.words} of the linked ${through.words} is not the ${own.words} of this record.`,
  /** The same at a save: nothing was written. */
  notSaved: (fact: string) =>
    `${fact} Nothing was saved. Choose the two that belong together.`,
  /** BILL-FIRST-1: another one says the same. `title` is undefined for a person
   * who may not read these records: then no more than that is told. */
  another: (
    type: string,
    parts: readonly string[],
    state: string,
    title: string | null | undefined,
  ) =>
    title === undefined
      ? `Another one is ${state} already.`
      : `Another ${type} record with this ${parts.length <= 1 ? parts[0]! : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)!}`} is ${state} already${title === null ? '' : ` (${title})`}.`,
  /** Without it nobody can tell whether it is the same one. */
  sameUnknown: (subject: string, part: string) =>
    `“${part}” on ${subject} is empty, so nobody can tell whether it was entered before. Fill it in first.`,
  /** PAY-FILE-1: who changed a field, and when; never to what. `name` is null
   * where the person may not read the record. */
  changed: (
    field: string,
    words: string,
    name: string | null,
    changes: readonly { readonly at: string; readonly by: string }[],
    more: number,
  ) =>
    `“${field}” of ${name ? `${words} ${name}` : `the ${words} of this record`} was changed ${changes
      .map(({ at, by }) => `on ${at} by ${by}`)
      .join(
        ', and before that ',
      )}${more ? `, and ${String(more)} more times` : ''}.`,
  /** BANK-MATCH-1: `open`: how many of `linked` the bank has not shown yet. */
  notMatched: (
    subject: string,
    label: string,
    linked: number,
    open: number,
    may: boolean,
  ) =>
    !may
      ? `${subject} waits for something you cannot see.`
      : linked === 0
        ? `${subject} is linked with no ${label} yet, so no bank can show its money.`
        : `${subject} waits for the bank: ${linked === 1 ? `its ${label} is` : `${String(open)} of its ${String(linked)} ${label} records are`} not matched with the bank yet.`,
  /** JOB-GAPS-276: a named list that must not be empty. `may`: the person may
   * read its lines. */
  noLine: (subject: string, lines: string, may: boolean) =>
    may
      ? `${subject} has no line under “${lines}” yet. Add one first.`
      : `${subject} waits for something you cannot see.`,
  /** FACTS-1: somebody holds what the fact is about at this very moment. */
  busy: (subject: string) =>
    `Something that belongs to ${subject} is being changed by somebody else at this moment. Nothing was changed. Try again.`,
  /** EVERY-LINKED-1: it names neither the finished record nor its stage. */
  staysFinished: (
    type: string,
    parentType: string,
    wanted: readonly string[],
  ) =>
    `The ${parentType} record this ${type} record belongs to is finished, and it was finished only because every one on it was ${either(wanted)}. So one that is not cannot be added or reopened there now. Nothing was changed. Somebody who may has to take the ${parentType} record back first.`,
  refused: (move: string, fact: string) =>
    `${move} is not possible now. ${fact} Nothing was changed.`,
  warned: (fact: string) => `${fact} You can still confirm.`,
  /** A Task's move of a record that one of its earlier steps makes. */
  unlooked: (move: string) =>
    `${move} moves a record this Task creates first, so whether something speaks against it could not be looked at yet.`,
});
