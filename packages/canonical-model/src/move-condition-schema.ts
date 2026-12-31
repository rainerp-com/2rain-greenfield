/**
 * The shape of what an action looks at before it goes on (`move-condition.ts`),
 * as a design holds it and as a release carries it. Apart from what works it
 * out: the schema of a design needs the shape alone.
 */
import { z } from 'zod';

import {
  AskedWhenSchema,
  CompiledAskedWhenSchema,
} from './asked-when-schema.js';
import {
  compiledLinkedHasParts,
  linkedHasParts,
  LinkedNameSchema as linkedName,
} from './linked-has-schema.js';
import {
  ConsentLocaleSchema,
  ConsentRevisionSchema,
  ConsentTextSchema,
  ConsentTitleSchema,
} from './consent-schema.js';
import { CompiledPaidAmount, PaidAmount } from './paid-amount-schema.js';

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
/** OUTSIDE-1-A1: of which records it is asked at all; absent, of every one. */
const asked = { askedWhen: AskedWhenSchema.optional() };
const compiledAsked = { askedWhen: CompiledAskedWhenSchema.optional() };
/** OUTSIDE-1-A4: the very words, and which version of them. The digest of all
 * of this is what a person agrees to, so another action or a new text is
 * another thing to agree to. */
const consent = z.strictObject({
  consentId: id,
  revision: ConsentRevisionSchema,
  locale: ConsentLocaleSchema,
  title: ConsentTitleSchema,
  text: ConsentTextSchema,
});
export type AgreedWords = z.infer<typeof consent>;
const notBookedParts = {
  kind: z.literal('notBooked'),
  /** SELL-HOME-1: nor has anything else it now, such as a check or a repair. */
  nobodyHas: z.literal(true).optional(),
  /** Only beside `nobodyHas`; absent, the company has not said. */
  stockLeaves: StockLeaves.optional(),
  otherwise,
};
/** OUTSIDE-1-A1: twelve, before that four. */
export const MAX_MOVE_CONDITIONS = 12;
/** What a runtime before `ASKED_WHEN_OPERATION_READER` takes. */
export const FEW_MOVE_CONDITIONS = 4;
/** PAY-FILE-1: how far back `unchangedFor` looks at most. */
export const MOST_DAYS_UNCHANGED = 365;
/** The facts that may stand on the act by which an engine issues a document. */
export const STANDS_ON_ISSUE: ReadonlySet<string> = new Set(['unchangedFor']);

export const MoveConditionDefinition = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('linkedIn'),
    ...asked,
    /** A single stored link of the move's record type. */
    relationId: id,
    /** States of the linked record type. */
    stateIds: z.array(id).min(1).max(12),
    otherwise,
  }),
  z.strictObject({ ...notBookedParts, ...asked }),
  /** OUTSIDE-1-A3: at least one record of a type names it (`linked-has.ts`). */
  z.strictObject({
    kind: z.literal('linkedHas'),
    ...asked,
    ...linkedHasParts(id),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('linesIn'),
    ...asked,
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
  z.strictObject({ kind: z.literal('partsTaken'), ...asked, otherwise }),
  /** BILL-FIRST-1: no other record of the type and company says the same in
   * these texts, dates and links while it is in one of these stages. */
  z.strictObject({
    kind: z.literal('noOther'),
    ...asked,
    fieldIds: z.array(id).max(4),
    relationIds: z.array(id).max(4),
    /** The stages of the type in which another one counts. */
    stateIds: z.array(id).min(1).max(12),
    otherwise: z.literal('refuse'),
  }),
  z.strictObject({ kind: z.literal('clocksStopped'), ...asked, otherwise }),
  z.strictObject({ kind: z.literal('partsBack'), ...asked, otherwise }),
  z.strictObject({ kind: z.literal('partsBilled'), ...asked, otherwise }),
  z.strictObject({
    kind: z.literal('linkedHereIn'),
    ...asked,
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
    ...asked,
    /** The count: a progress measure over a line table of the record. */
    measureId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('textGiven'),
    ...asked,
    /** A field of the move's own record, or with `asks` a link of it. */
    fieldId: id,
    /** CHANGE-ACT: the action itself asks for this link, as `argumentFields`
     * says it of a field; `warn` then only says that it may stay empty. */
    asks: z.literal(true).optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('wordsAgreed'),
    ...asked,
    consent,
    otherwise: z.literal('refuse'),
  }),
  z.strictObject({
    kind: z.literal('linkedActive'),
    ...asked,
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
    ...asked,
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
    ...asked,
    /** The link to what books the money, or its link to this record. */
    relationId: id,
    otherwise,
  }),
  /** ROUTES-3: all that a place plan checks of this trip holds. */
  z.strictObject({
    kind: z.literal('planHolds'),
    ...asked,
    /** The record type whose place plan goes by this one. */
    planEntityId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('hasLine'),
    ...asked,
    /** The line table's link to this record. */
    relationId: id,
    otherwise,
  }),
  /** PAY-FILE-1: a field was not changed in the last so many days. */
  z.strictObject({
    kind: z.literal('unchangedFor'),
    ...asked,
    /** The link to the record it stands on; absent, the record itself. */
    relationId: id.optional(),
    /** A typed field, or a link, of that record. */
    fieldId: id,
    days: z.int().min(1).max(MOST_DAYS_UNCHANGED),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('creditLimit'),
    ...asked,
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
    ...asked,
    /** So many percent of what was billed; absent, all of it. */
    share: z.string().max(8).optional(),
    /** OUTSIDE-1-A7: so much is paid, whatever its bills come to. */
    amount: PaidAmount.optional(),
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
export type LinkedName = z.infer<typeof linkedName>;
/** The compiled condition a move's catalog effect carries. */
export const CompiledMoveCondition = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('linkedIn'),
    ...compiledAsked,
    relationId: id,
    targetEntityId: id,
    targetStateFieldId: id,
    stateIds: z.array(id).min(1).max(12),
    /** The linked type's own get: who may read it may be told its name. */
    readQueryId: id,
    otherwise,
  }),
  z.strictObject({ ...notBookedParts, ...compiledAsked }),
  z.strictObject({
    kind: z.literal('linkedHas'),
    ...compiledAsked,
    ...compiledLinkedHasParts,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('linesIn'),
    ...compiledAsked,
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
    ...compiledAsked,
    /** The "take from stock" operation whose lines are asked about. */
    takeOperationId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('clocksStopped'),
    ...compiledAsked,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('partsBack'),
    ...compiledAsked,
    /** The "take from stock" operation whose slips are asked about. */
    takeOperationId: id,
    /** Absent where nothing bills them, so no price is known. */
    price: partsPrice.optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('partsBilled'),
    ...compiledAsked,
    takeOperationId: id,
    price: partsPrice,
    /** The gets of the invoice types they are billed on. */
    billReadQueryIds: z.array(id).min(1).max(16),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('linkedHereIn'),
    ...compiledAsked,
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
    ...compiledAsked,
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
    ...compiledAsked,
    fieldId: id,
    fieldLabel: z.string().min(1).max(120),
    /** CHANGE-ACT: the action itself asks for it, so it is filled in with the
     * press; absent, it is written on the record before. */
    asked: z.literal(true).optional(),
    /** CHANGE-ACT: no text, so anything that is there will do. */
    value: z.literal(true).optional(),
    /** CHANGE-ACT: it is a link, and by which operation the press sets it. */
    link: z.strictObject({ operationId: id, targetEntityId: id }).optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('wordsAgreed'),
    ...compiledAsked,
    consent,
    otherwise: z.literal('refuse'),
  }),
  z.strictObject({
    kind: z.literal('linkedActive'),
    ...compiledAsked,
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
    ...compiledAsked,
    entityId: id,
    through: linkedName,
    theirs: linkedName,
    own: linkedName,
    saves: z.literal(true).optional(),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('noOther'),
    ...compiledAsked,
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
    ...compiledAsked,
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
    ...compiledAsked,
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
    kind: z.literal('planHolds'),
    ...compiledAsked,
    planEntityId: id,
    label: z.string().min(1).max(200),
    /** Every list it is worked out from: who may read them all is told. */
    readQueryIds: z.array(id).min(1).max(64),
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('hasLine'),
    ...compiledAsked,
    relationId: id,
    lineEntityId: id,
    linesLabel: z.string().min(1).max(120),
    /** The lines' own get: who may read it may be told there is none. */
    readQueryId: id,
    otherwise,
  }),
  z.strictObject({
    kind: z.literal('creditLimit'),
    ...compiledAsked,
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
    ...compiledAsked,
    share: z.string().max(8).optional(),
    amount: CompiledPaidAmount.optional(),
    /** The gets of the customer invoices, and of the money held for it. */
    billReadQueryIds: z.array(id).max(64),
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
/** PAY-FILE-1: the same on the act by which an engine issues a document. */
export const CompiledIssueConditions = z.strictObject({
  entityId: id,
  conditions: z
    .array(CompiledMoveCondition)
    .min(1)
    .max(MAX_MOVE_CONDITIONS)
    .refine((all) => all.every(({ kind }) => STANDS_ON_ISSUE.has(kind))),
});
