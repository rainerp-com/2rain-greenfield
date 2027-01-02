import { z } from 'zod';

import {
  recordConditionSchema,
  type RecordCondition,
} from './record-condition.js';
import {
  collectPriceTermSchema,
  type CollectPriceTerm,
} from './line-totals-schema.js';
import { billRulesSchema, type BillRules } from './bill-rules.js';

/** RATED-SOURCES-1: most lookups one calculated price reads. */
export const COLLECT_LOOKUP_CAP = 4;
/** The canonical signed decimal (schemas.ts; repeated: that module imports this one). */
const decimal = z
  .string()
  .regex(/^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/);

/**
 * X5-DOCGEN declarations (see document-generation.ts). One optional v6 key, a
 * list, emitted only when declared (the `documentTaxes` pattern), so a
 * release without it keeps every byte. Slice 1 declares the `create` target
 * (one record raises another through the target's own create operation);
 * slice 2 adds the `bill` target (a record's lines billed onto an invoice).
 */
export interface DocumentGenerationMapping {
  /** A stored field or a link of the source (or of its line). */
  readonly from: string;
  /** A field or a link of the target (or of its line). */
  readonly to: string;
}

/** OUTSIDE-1-A5: a copy of a button that makes a record. */
export interface DocumentGenerationCreateMapping extends DocumentGenerationMapping {
  /** Of a choice: which answer there each answer here becomes, all of them. */
  readonly options?: readonly DocumentGenerationMapping[] | undefined;
}

/** One list of the source copied into one list of the new record. */
export interface DocumentGenerationCreateLines {
  /** The source's line table relation (line -> source). */
  readonly fromRelationId: string;
  /** The target's line table relation (line -> target). */
  readonly toRelationId: string;
  /** SUPPLIER-CREDIT-1: a link on the target line to the source line,
   * written with the source line's ID. */
  readonly backLinkRelationId?: string | undefined;
  readonly map: readonly DocumentGenerationCreateMapping[];
  /** OUTSIDE-1-A5: only the lines with one of these answers in this choice of
   * theirs (hired to one list, sold to another). */
  readonly only?:
    | { readonly fieldId: string; readonly optionIds: readonly string[] }
    | undefined;
  /**
   * DOCUMENT-FROM-SOURCE-1: copy only the source lines whose needed
   * quantity is more than what they have, writing the difference
   * (needed less have) into a target line field. Both are stored
   * decimals of the source line; an empty cell counts as zero.
   * COPY-LEFT-1: `haveFieldId` may name a total of the line instead
   * (`shortfall-total.ts`), worked out at the press.
   */
  readonly shortfall?:
    | {
        readonly neededFieldId: string;
        readonly haveFieldId: string;
        readonly toFieldId: string;
      }
    | undefined;
  /**
   * BUILTIN-LINKS-2 (review S1): the source line's quantity is counted
   * in a stored unit, and the target line holds no unit: its quantity
   * is in the item's own (base) unit. The press reads each copied
   * line's unit and its item's base unit in the same transaction and
   * refuses, naming the line, unless an exact conversion exists. The
   * binder derives it from both modules' declarations; it is never
   * chosen by hand.
   */
  readonly unit?:
    | {
        readonly fromFieldId: string;
        readonly itemFieldId: string;
        readonly baseUnitFieldId: string;
      }
    | undefined;
}
/** OUTSIDE-1-A6: a place for files: a files field, or one kind of it. */
export interface DocumentGenerationFilePlace {
  readonly fieldId: string;
  readonly categoryId?: string | undefined;
}
/** Which files go along with what a button makes, each as a link of its own. */
export interface DocumentGenerationFiles {
  readonly places: readonly {
    readonly from: DocumentGenerationFilePlace;
    readonly to: DocumentGenerationFilePlace;
  }[];
  /** A file that does not go: nothing is made, or the rest goes on. */
  readonly whenLeft: 'stop' | 'goOn';
}
/** Most places one button takes files from. */
export const DOCGEN_FILE_PLACES = 24;
/** Most further lists one button copies beside its first. */
export const DOCGEN_MORE_LISTS = 7;
/** Every list a button copies, its first one first. */
export const createdLists = (target: {
  readonly lines?: DocumentGenerationCreateLines | undefined;
  readonly moreLines?: readonly DocumentGenerationCreateLines[] | undefined;
}): readonly DocumentGenerationCreateLines[] => [
  ...(target.lines ? [target.lines] : []),
  ...(target.moreLines ?? []),
];

export interface DocumentGenerationDeclaration {
  readonly schemaVersion: 'v6';
  /** The generate operation this declaration drives (recorded once). */
  readonly operationId: string;
  /** The button: "Raise repair order". */
  readonly label: string;
  /** A tenant-built, company-owned record type. */
  readonly sourceEntityId: string;
  /** The source states a press is allowed in; absent: every state. */
  readonly gateStateIds?: readonly string[] | undefined;
  /** FACTS-OF-DATES-1: what must hold of the record beside its state. */
  readonly gateWhen?: RecordCondition | undefined;
  /** SMALL-GAPS-275: the stages of the record that mean its work is done, as
   * its owner named them. Its list "Ready to bill" shows the records in them
   * that this button has not billed in full. */
  readonly readyStateIds?: readonly string[] | undefined;
  /** STAGE-BILLS-1: what the owner says of the lines a bill button bills: an
   * agreed total, extras, what is never billed or waits, a difference that is
   * charged on, a deposit that follows them. */
  readonly rules?: BillRules | undefined;
  readonly target:
    | DocumentGenerationCreateTarget
    | DocumentGenerationBillTarget
    | DocumentGenerationCollectTarget
    | DocumentGenerationCreditTarget
    | DocumentGenerationUnusedTimeTarget
    | DocumentGenerationTakeBackTarget
    | DocumentGenerationMoveLinesTarget;
}

/**
 * RETURN-CREDIT-1: pressed on a record whose lines take stock, part of which
 * can come back, and are billed by a button. Drafts one credit note per
 * invoice concerned, one line per billed line, for what came back and is not
 * credited yet, at the price the line was billed at. It issues nothing.
 */
export interface DocumentGenerationCreditTarget {
  readonly kind: 'credit';
  /** A credit note type whose lines each name the invoice line they take back. */
  readonly documentEntityId: string;
  /** The operation that takes the record's lines from stock. */
  readonly takeOperationId: string;
  /** A number of the credit's line: how many came back, in the stock unit. */
  readonly quantityFieldId: string;
  /** A text of the credit's line that says what came back. */
  readonly describeFieldId?: string | undefined;
}

/** Whether a button gives back money for time: billed ahead and not used, or
 * clocked and corrected since. Both draft one credit note per invoice. */
export const givesTimeBack = <T extends { readonly kind: string }>(
  target: T,
): target is Extract<T, { readonly kind: 'unusedTime' | 'correctedTime' }> =>
  target.kind === 'unusedTime' || target.kind === 'correctedTime';

/**
 * CREDIT-AHEAD-1: pressed on a record whose time was billed in advance under a
 * price rule that gives back what was not used (`earlyEnd: prorateAndRefund`).
 * Once the time has ended it drafts one credit note per invoice concerned, one
 * line per invoice line, for what is billed above what the rule's own
 * calculation says the time costs. It issues nothing.
 */
interface TimeGivenBack {
  /** A credit note type whose lines each name the invoice line they take back. */
  readonly documentEntityId: string;
  /** A text of the credit's line that says what it is for. */
  readonly describeFieldId?: string | undefined;
}
/** CLOCK-FIX-1, `correctedTime`: the same button for clocked time that was
 * corrected after it was invoiced. */
export type DocumentGenerationUnusedTimeTarget =
  | (TimeGivenBack & { readonly kind: 'unusedTime' })
  | (TimeGivenBack & { readonly kind: 'correctedTime' });

/**
 * START-UNDO-1: pressed on the record an earlier press was made on. It calls
 * off, all or none, every record that press made, while nothing has happened
 * with any of them, and takes the pressed record back to where it stood.
 */
export interface DocumentGenerationTakeBackTarget {
  readonly kind: 'takeBack';
  /** The button, or the action of this record, whose last press it undoes. */
  readonly pressOperationId: string;
  /** For an action: the record's own action that leads back. */
  readonly backOperationId?: string | undefined;
  /** Written by the compiler (`boundTakeBacks`); an authored one is refused:
   * each type the press makes, and its own actions that call one off. */
  readonly made?: readonly TakenBackType[] | undefined;
}
/**
 * LINES-MOVE-1: pressed on a record with lines. It moves the lines a person
 * ticks, with what belongs to them, to another open record of the same type,
 * or into a new one. The declaration's gate names the stages of both.
 */
export interface DocumentGenerationMoveLinesTarget {
  readonly kind: 'moveLines';
  /** The line table whose lines are ticked (line -> record). */
  readonly linesRelationId: string;
  /** Other lines of the record that go along: their table, and the link by
   * which each names the line it belongs to. */
  readonly along?:
    | readonly { readonly relationId: string; readonly byRelationId: string }[]
    | undefined;
  /** Links and fields of the record that both must have alike. */
  readonly sameIds?: readonly string[] | undefined;
  /** More of the record that a new one copies. */
  readonly copyIds?: readonly string[] | undefined;
  /** Written by the compiler (`boundLineMoves`); an authored one is refused:
   * `sameIds` with every customer, currency and stock place. */
  readonly agreeIds?: readonly string[] | undefined;
}
export interface TakenBackType {
  readonly entityId: string;
  readonly callOffOperationIds: readonly string[];
}

/**
 * BILLABLE-SOURCES-1: one record type whose records are billable, each record
 * one invoice line: quantity (a number, or the hours between two instants)
 * times a price (a number of the record, or of a record it links to),
 * rounded half-even to the cent. A record is collectable while it is in one
 * of `billableStateIds`, links to the invoice's customer, is in the invoice's
 * currency and was earned (`earnedFieldId`) inside the invoice's period.
 */
export interface DocumentGenerationBillableSource {
  /** A tenant-built, company-owned record type (not a line table). */
  readonly entityId: string;
  /** A link of the record to the invoice's customer type. */
  readonly counterpartyRelationId: string;
  readonly currency: { readonly fieldId: string } | { readonly code: string };
  /** The record states that make it billable (approved, delivered). */
  readonly billableStateIds: readonly string[];
  /** A date of the record: the day it was earned (inside the period). */
  readonly earnedFieldId: string;
  readonly quantity:
    | { readonly kind: 'field'; readonly fieldId: string }
    | {
        readonly kind: 'duration';
        readonly startFieldId: string;
        readonly endFieldId: string;
      };
  readonly price:
    | { readonly kind: 'field'; readonly fieldId: string }
    | {
        readonly kind: 'linked';
        readonly relationId: string;
        readonly fieldId: string;
      }
    | DocumentGenerationCalculatedPrice;
  readonly role?: { readonly roleId: string } | undefined;
  readonly taxCode?:
    { readonly code: string } | { readonly fieldId: string } | undefined;
  /** Plain record cells copied onto the invoice line. */
  readonly copy?: readonly DocumentGenerationMapping[] | undefined;
  readonly words?: DocumentGenerationLineWords | undefined;
}

/**
 * RATED-SOURCES-1: the price of a billable record as a calculation in the
 * one formula language (`NumberTerm`, the same terms a derived total reads:
 * + - x /, min, max, round, if/else), evaluated at the press. A `field` term
 * reads a stored number of the billed record (a typed value or a stored
 * formula), or the `valueFieldId` of one of `lookups`: the value of the row of
 * an owner-built table the lookup picks. A `path` term (RATED-SOURCES-2)
 * reads a number of the record the billed record links to, at the press (a
 * customer's discount as it is when the button is pressed, not as it was when
 * the billed record was last saved). There is no closed list of price
 * kinds: a band, a zone, a weight break or a customer rate is a lookup, and
 * anything done to it is the formula. A draft is repriced from the current
 * tables at every press until it is issued; the open-item core posts exactly
 * the issued lines, so an issued invoice never reprices.
 */
export interface DocumentGenerationCalculatedPrice {
  readonly kind: 'calculated';
  readonly expression: CollectPriceTerm;
  readonly lookups?: readonly DocumentGenerationLookup[] | undefined;
}

/**
 * RATED-SOURCES-1: one lookup in an owner table (a company-owned record type
 * you built; read in the invoice's company). The rows whose `match` keys
 * equal the record's are its rows. With `band`, the row with the largest
 * `fromFieldId` at or below the measured value (the record's
 * `measureFieldId`, or else the billed quantity) is chosen, both edges exact:
 * a value on an edge is in the band that starts there, never in two. Without
 * `band`, exactly one row must match. The lookup's value is the chosen row's
 * `valueFieldId`.
 */
export interface DocumentGenerationLookup {
  readonly tableEntityId: string;
  readonly valueFieldId: string;
  readonly band?:
    | {
        /** A number of a table row: the band starts at this value. */
        readonly fromFieldId: string;
        /** A stored number of the billed record the band is chosen by. */
        readonly measureFieldId?: string | undefined;
      }
    | undefined;
  /** Equal keys (a field or link of each) that pick the record's rows. */
  readonly match?:
    | readonly {
        readonly tableKey: string;
        readonly recordKey: string;
      }[]
    | undefined;
}

/**
 * BILLABLE-SOURCES-1: pressed on a draft invoice (the declaration's source),
 * collects every open billable record of the declared types for the
 * invoice's customer, currency and company, earned inside the invoice's
 * period, one line per record, each record billed once until its invoice is
 * voided (the open-item core's consume-once rows).
 */
export interface DocumentGenerationCollectTarget {
  readonly kind: 'collect';
  /** Date fields of the invoice: the period collected, both days included. */
  readonly periodFromFieldId: string;
  readonly periodToFieldId: string;
  readonly sources: readonly DocumentGenerationBillableSource[];
}

/**
 * INVOICE-WORDS-1: what a drafted invoice line says. The billed row's own text
 * when it has any, else the name, with the code, of the record it links to: a
 * copy of that moment. Text fields only, so never a cost or a pay rate; the
 * press leaves out what the person pressing may not read.
 */
export interface DocumentGenerationLineWords {
  /** A text field of the invoice line that nothing but a reader reads. */
  readonly toFieldId: string;
  /** A text field of the billed row. */
  readonly ownFieldId?: string | undefined;
  readonly link?:
    | {
        /** A link of the billed row. */
        readonly relationId: string;
        /** Text fields of the linked record. */
        readonly nameFieldId: string;
        readonly codeFieldId?: string | undefined;
      }
    | undefined;
}

/** X5-DOCGEN slice 2: each line of a source's line table, whole, once. */
export interface DocumentGenerationRelationLines {
  readonly kind: 'relation';
  /** The source's line table relation (line -> source). */
  readonly relationId: string;
  /** A stored amount of the line, at most two decimals (A11). */
  readonly amountFieldId: string;
  /** A2: one role, or a choice of the line mapped option by option. */
  readonly role?:
    | { readonly roleId: string }
    | {
        readonly fieldId: string;
        readonly map: readonly {
          readonly optionId: string;
          readonly roleId: string;
        }[];
      }
    | undefined;
  readonly taxCode?:
    | { readonly code: string }
    | { readonly fieldId: string }
    | { readonly kind: string }
    | undefined;
  /** Plain line cells copied onto the invoice line (A11). */
  readonly copy?: readonly DocumentGenerationMapping[] | undefined;
  readonly words?: DocumentGenerationLineWords | undefined;
  /**
   * EVERY-LINKED-1: the line is billed in shares of its amount (bill-share.ts):
   * up to the percent typed at the press, less what its live bills charge.
   */
  readonly share?:
    | {
        /** An amount of the line: money agreed ahead, used in step. */
        readonly depositFieldId?: string | undefined;
        /** A text field of the invoice line: receives percent and amount. */
        readonly describeFieldId: string;
      }
    | undefined;
  /** TOGETHER-1: the customer is a link of each line; one draft for each. */
  readonly eachCustomer?: true | undefined;
  /**
   * A7, the `invoiced` operand bound to the line table's update and
   * archive: `notOnInvoice` refuses while the line is on any live invoice
   * row, `notIssued` while it is on an issued one.
   */
  readonly lock?: 'notOnInvoice' | 'notIssued' | undefined;
}

/**
 * BILL-TAKEN-1: each quantity the source's lines took from stock (the line
 * table's Take, `lineStock`), once per slip line, less what was put back,
 * times a price of the source line, rounded once half-even to the cent.
 */
export interface DocumentGenerationTakenLines {
  readonly kind: 'taken';
  /** The line table's active Take operation (it carries `lineStock`). */
  readonly takeOperationId: string;
  /** The source's line table relation (line -> source). */
  readonly relationId: string;
  /** A stored amount of the source line: the price of one stock unit. */
  readonly priceFieldId: string;
  /** The line's typed total; the press says when it is not quantity x price. */
  readonly totalFieldId?: string | undefined;
  /** A text field of the invoice line: receives quantity, unit and slip. */
  readonly describeFieldId?: string | undefined;
  readonly role?: DocumentGenerationRelationLines['role'];
  readonly taxCode?: DocumentGenerationRelationLines['taxCode'];
  /** Plain cells of the source line copied onto the invoice line. */
  readonly copy?: readonly DocumentGenerationMapping[] | undefined;
}

/**
 * HOURS-TO-BILL-1: the time people clocked on the source record (its time
 * block, `time.entry/v1`), at a SELLING rate per hour. The rate is a number
 * somebody keeps on a record; a pay rate is no field of any record, so it
 * cannot be named here. Each ended time entry is billed once, ever, until its
 * invoice is voided. Rounding is applied once, to each entry; the amount is
 * rounded once, half to even, on each invoice line.
 */
export interface DocumentGenerationTimeLines {
  readonly kind: 'time';
  /** The selling rate per hour, in the bill's currency. */
  readonly rate:
    | { readonly kind: 'field'; readonly fieldId: string }
    | {
        readonly kind: 'linked';
        readonly relationId: string;
        readonly fieldId: string;
      }
    | DocumentGenerationTimeRateLookup;
  /** Each entry as clocked, or up to the next full quarter of an hour. */
  readonly rounding: 'exact' | 'quarterHourUp';
  /** One line per time entry, per person, or for all of it. */
  readonly detail: 'entry' | 'person' | 'total';
  /**
   * Only approved time: the record is in one of these states, and the entry
   * ended before the record entered them. Absent: every ended entry.
   */
  readonly approvedStateIds?: readonly string[] | undefined;
  /** A text field of the invoice line: whose or how much time, rate, days. */
  readonly describeFieldId: string;
  readonly role?: { readonly roleId: string } | undefined;
  readonly taxCode?:
    { readonly code: string } | { readonly fieldId: string } | undefined;
}

/**
 * The one row of an owner-built rate table: the row of the person who
 * clocked the time (`personRelationId`, a link of the row to the record their
 * sign-in is linked to) and of the source's own values (`match`). Without
 * either, the table holds one row: one rate for everybody.
 */
export interface DocumentGenerationTimeRateLookup {
  readonly kind: 'lookup';
  readonly tableEntityId: string;
  readonly valueFieldId: string;
  readonly personRelationId?: string | undefined;
  readonly match?: DocumentGenerationLookup['match'];
}

/** X5-DOCGEN slice 2 (A1-A4, A11, A12, N3-N6): lines billed onto an invoice. */
export interface DocumentGenerationBillTarget {
  readonly kind: 'bill';
  /** A declared receivable, debit-side open item with lines. */
  readonly documentEntityId: string;
  /** A link on the source to the document's counterparty type. */
  readonly counterpartyRelationId: string;
  readonly currency: { readonly fieldId: string } | { readonly code: string };
  /** A12: tagged; a line table, what its lines took, or clocked time. */
  readonly lines:
    | DocumentGenerationRelationLines
    | DocumentGenerationTakenLines
    | DocumentGenerationTimeLines;
  /** A1: a date field of the source or of its line, or the press day. */
  readonly earned:
    | { readonly kind: 'field'; readonly fieldId: string }
    | { readonly kind: 'pressDay' }
    /** BILL-TAKEN-1: the business day each quantity was taken; with, and
     * only with, `lines.kind: 'taken'`. */
    | { readonly kind: 'taken' }
    /** HOURS-TO-BILL-1: the last work day a line bills; with, and only with,
     * `lines.kind: 'time'`. */
    | { readonly kind: 'worked' };
  /** A3, N4: up to 4 more source header fields that freeze a drafted line. */
  readonly fenceFieldIds?: readonly string[] | undefined;
  /** N5: the states a drafted line stays issuable in (default: the gate). */
  readonly holdStateIds?: readonly string[] | undefined;
  /** PICK-1: a new draft has the day on which it is made, as its company counts
   * days. Absent: somebody types it before the bill is issued. */
  readonly dated?: 'pressDay' | undefined;
  /**
   * INVOICE-WORDS-1: the field a new draft is named in. Never authored: the
   * compiler writes it from the design (`draftNameField`) for a button that
   * writes words, so what the approver read is what the press does.
   */
  readonly draftNameFieldId?: string | undefined;
}

export interface DocumentGenerationCreateTarget {
  readonly kind: 'create';
  readonly entityId: string;
  /**
   * A link on the target to the source, written with the source's ID.
   * X5-DOCGEN-3b: absent only on a built-in target (provenance is the
   * once-store's row until the target can carry a tenant link).
   */
  readonly backLinkRelationId?: string | undefined;
  /** X5-DOCGEN-3b: built-in target fields the press stamps with its instant.
   * SUPPLIER-CREDIT-1: on a tenant target, its own date and time fields. */
  readonly stampFieldIds?: readonly string[] | undefined;
  readonly header: readonly DocumentGenerationCreateMapping[];
  readonly lines?: DocumentGenerationCreateLines | undefined;
  /** OUTSIDE-1-A5: more lists, each from one of the source into one of the
   * target. No line stands in two of them. Only beside `lines`. */
  readonly moreLines?: readonly DocumentGenerationCreateLines[] | undefined;
  /**
   * MAKE-STOCK-1: one line of the target made from the source record itself:
   * its own fields and links, copied as typed, and the unit its linked item is
   * counted in. An empty cell a required one is copied from refuses the press
   * by its name. Never with `lines` or `perLine`, nor into a built-in type.
   */
  readonly ownLine?:
    | {
        /** The target's line table relation (line -> target). */
        readonly toRelationId: string;
        readonly map: readonly DocumentGenerationMapping[];
        readonly unit?:
          | {
              readonly toFieldId: string;
              /** The source's link to the item. */
              readonly itemRelationId: string;
              readonly baseUnitFieldId: string;
            }
          | undefined;
      }
    | undefined;
  /**
   * X5-DOCGEN-3a: one target record per live line of this source line table
   * (line -> source); the header map may read the line's fields and links.
   */
  readonly perLine?: { readonly relationId: string } | undefined;
  /**
   * MANY-MAKERS-1: one target record per live record that names this one by
   * `relationId` (that record -> source), is in one of `stateIds` and has none
   * yet. The header map may read the linked record's fields and links, and the
   * link back names the linked record.
   */
  readonly perLinked?:
    | { readonly relationId: string; readonly stateIds: readonly string[] }
    | undefined;
  readonly repeat: 'once' | 'eachPress';
  /**
   * RECORD-FOLLOWS-2: what the button writes into a choice of the record it
   * makes ("Direction": back). Two buttons that make one type from one record
   * are told apart by it, and the once-store then keeps them apart.
   */
  readonly mark?:
    { readonly fieldId: string; readonly optionId: string } | undefined;
  /** OUTSIDE-1-A6: the files that go along (created-files.ts). */
  readonly files?: DocumentGenerationFiles | undefined;
}

export function documentGenerationSchemas(canonicalId: z.ZodType<string>) {
  const map = z
    .array(z.strictObject({ from: canonicalId, to: canonicalId }))
    .max(24);
  const answers = z
    .array(z.strictObject({ from: canonicalId, to: canonicalId }))
    .min(1)
    .max(100);
  const filePlace = z.strictObject({
    fieldId: canonicalId,
    categoryId: canonicalId.optional(),
  });
  const createMap = z
    .array(
      z.strictObject({
        from: canonicalId,
        to: canonicalId,
        options: answers.optional(),
      }),
    )
    .max(24);
  const createLines = z.strictObject({
    fromRelationId: canonicalId,
    toRelationId: canonicalId,
    backLinkRelationId: canonicalId.optional(),
    map: createMap.min(1),
    only: z
      .strictObject({
        fieldId: canonicalId,
        optionIds: z.array(canonicalId).min(1).max(100),
      })
      .optional(),
    shortfall: z
      .strictObject({
        neededFieldId: canonicalId,
        haveFieldId: canonicalId,
        toFieldId: canonicalId,
      })
      .optional(),
    unit: z
      .strictObject({
        fromFieldId: canonicalId,
        itemFieldId: canonicalId,
        baseUnitFieldId: canonicalId,
      })
      .optional(),
  });
  const words = z
    .strictObject({
      toFieldId: canonicalId,
      ownFieldId: canonicalId.optional(),
      link: z
        .strictObject({
          relationId: canonicalId,
          nameFieldId: canonicalId,
          codeFieldId: canonicalId.optional(),
        })
        .optional(),
    })
    .optional();
  const billRole = z
    .union([
      z.strictObject({ roleId: canonicalId }),
      z.strictObject({
        fieldId: canonicalId,
        map: z
          .array(
            z.strictObject({
              optionId: canonicalId,
              roleId: canonicalId,
            }),
          )
          .min(1)
          .max(12),
      }),
    ])
    .optional();
  const billTaxCode = z
    .union([
      z.strictObject({ code: z.string().min(1).max(64) }),
      z.strictObject({ fieldId: canonicalId }),
      // SALES-TAX-T4A: the tax rules answer for this kind of line.
      z.strictObject({ kind: z.string().min(1).max(120) }),
    ])
    .optional();
  const declaration: z.ZodType<DocumentGenerationDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    operationId: canonicalId,
    label: z.string().min(1).max(60),
    sourceEntityId: canonicalId,
    gateStateIds: z.array(canonicalId).min(1).max(12).optional(),
    gateWhen: recordConditionSchema(canonicalId).optional(),
    readyStateIds: z.array(canonicalId).min(1).max(12).optional(),
    rules: billRulesSchema(canonicalId).optional(),
    target: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('create'),
        entityId: canonicalId,
        backLinkRelationId: canonicalId.optional(),
        stampFieldIds: z.array(canonicalId).min(1).max(4).optional(),
        header: createMap,
        lines: createLines.optional(),
        moreLines: z
          .array(createLines)
          .min(1)
          .max(DOCGEN_MORE_LISTS)
          .optional(),
        ownLine: z
          .strictObject({
            toRelationId: canonicalId,
            map: map.min(1),
            unit: z
              .strictObject({
                toFieldId: canonicalId,
                itemRelationId: canonicalId,
                baseUnitFieldId: canonicalId,
              })
              .optional(),
          })
          .optional(),
        perLine: z.strictObject({ relationId: canonicalId }).optional(),
        perLinked: z
          .strictObject({
            relationId: canonicalId,
            stateIds: z.array(canonicalId).min(1).max(12),
          })
          .optional(),
        repeat: z.enum(['once', 'eachPress']),
        mark: z
          .strictObject({ fieldId: canonicalId, optionId: canonicalId })
          .optional(),
        files: z
          .strictObject({
            places: z
              .array(z.strictObject({ from: filePlace, to: filePlace }))
              .min(1)
              .max(DOCGEN_FILE_PLACES),
            whenLeft: z.enum(['stop', 'goOn']),
          })
          .optional(),
      }),
      z.strictObject({
        kind: z.literal('bill'),
        documentEntityId: canonicalId,
        counterpartyRelationId: canonicalId,
        currency: z.union([
          z.strictObject({ fieldId: canonicalId }),
          z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
        ]),
        lines: z.discriminatedUnion('kind', [
          z.strictObject({
            kind: z.literal('relation'),
            relationId: canonicalId,
            amountFieldId: canonicalId,
            role: billRole,
            taxCode: billTaxCode,
            copy: map.min(1).optional(),
            words,
            share: z
              .strictObject({
                depositFieldId: canonicalId.optional(),
                describeFieldId: canonicalId,
              })
              .optional(),
            eachCustomer: z.literal(true).optional(),
            lock: z.enum(['notOnInvoice', 'notIssued']).optional(),
          }),
          z.strictObject({
            kind: z.literal('taken'),
            takeOperationId: canonicalId,
            relationId: canonicalId,
            priceFieldId: canonicalId,
            totalFieldId: canonicalId.optional(),
            describeFieldId: canonicalId.optional(),
            role: billRole,
            taxCode: billTaxCode,
            copy: map.min(1).optional(),
          }),
          z.strictObject({
            kind: z.literal('time'),
            rate: z.discriminatedUnion('kind', [
              z.strictObject({
                kind: z.literal('field'),
                fieldId: canonicalId,
              }),
              z.strictObject({
                kind: z.literal('linked'),
                relationId: canonicalId,
                fieldId: canonicalId,
              }),
              z.strictObject({
                kind: z.literal('lookup'),
                tableEntityId: canonicalId,
                valueFieldId: canonicalId,
                personRelationId: canonicalId.optional(),
                match: z
                  .array(
                    z.strictObject({
                      tableKey: canonicalId,
                      recordKey: canonicalId,
                    }),
                  )
                  .min(1)
                  .max(4)
                  .optional(),
              }),
            ]),
            rounding: z.enum(['exact', 'quarterHourUp']),
            detail: z.enum(['entry', 'person', 'total']),
            approvedStateIds: z.array(canonicalId).min(1).max(12).optional(),
            describeFieldId: canonicalId,
            role: z.strictObject({ roleId: canonicalId }).optional(),
            taxCode: z
              .union([
                z.strictObject({ code: z.string().min(1).max(64) }),
                z.strictObject({ fieldId: canonicalId }),
              ])
              .optional(),
          }),
        ]),
        earned: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
          z.strictObject({ kind: z.literal('pressDay') }),
          z.strictObject({ kind: z.literal('taken') }),
          z.strictObject({ kind: z.literal('worked') }),
        ]),
        fenceFieldIds: z.array(canonicalId).min(1).max(4).optional(),
        holdStateIds: z.array(canonicalId).min(1).max(12).optional(),
        dated: z.literal('pressDay').optional(),
        // Written by the compiler; an authored one is refused (`billProblem`).
        draftNameFieldId: canonicalId.optional(),
      }),
      z.strictObject({
        kind: z.literal('credit'),
        documentEntityId: canonicalId,
        takeOperationId: canonicalId,
        quantityFieldId: canonicalId,
        describeFieldId: canonicalId.optional(),
      }),
      z.strictObject({
        kind: z.enum(['unusedTime', 'correctedTime']),
        documentEntityId: canonicalId,
        describeFieldId: canonicalId.optional(),
      }),
      z.strictObject({
        kind: z.literal('takeBack'),
        pressOperationId: canonicalId,
        backOperationId: canonicalId.optional(),
        // Written by the compiler; an authored one is refused.
        made: z
          .array(
            z.strictObject({
              entityId: canonicalId,
              callOffOperationIds: z.array(canonicalId).min(1).max(48),
            }),
          )
          .min(1)
          .max(24)
          .optional(),
      }),
      z.strictObject({
        kind: z.literal('moveLines'),
        linesRelationId: canonicalId,
        along: z
          .array(
            z.strictObject({
              relationId: canonicalId,
              byRelationId: canonicalId,
            }),
          )
          .min(1)
          .max(8)
          .optional(),
        sameIds: z.array(canonicalId).min(1).max(12).optional(),
        copyIds: z.array(canonicalId).min(1).max(24).optional(),
        // Written by the compiler; an authored one is refused.
        agreeIds: z.array(canonicalId).max(48).optional(),
      }),
      z.strictObject({
        kind: z.literal('collect'),
        periodFromFieldId: canonicalId,
        periodToFieldId: canonicalId,
        sources: z
          .array(
            z.strictObject({
              entityId: canonicalId,
              counterpartyRelationId: canonicalId,
              currency: z.union([
                z.strictObject({ fieldId: canonicalId }),
                z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
              ]),
              billableStateIds: z.array(canonicalId).min(1).max(12),
              earnedFieldId: canonicalId,
              quantity: z.discriminatedUnion('kind', [
                z.strictObject({
                  kind: z.literal('field'),
                  fieldId: canonicalId,
                }),
                z.strictObject({
                  kind: z.literal('duration'),
                  startFieldId: canonicalId,
                  endFieldId: canonicalId,
                }),
              ]),
              price: z.discriminatedUnion('kind', [
                z.strictObject({
                  kind: z.literal('field'),
                  fieldId: canonicalId,
                }),
                z.strictObject({
                  kind: z.literal('linked'),
                  relationId: canonicalId,
                  fieldId: canonicalId,
                }),
                // RATED-SOURCES-1: a calculation over the record's numbers
                // and the values of owner-table lookups.
                z.strictObject({
                  kind: z.literal('calculated'),
                  expression: collectPriceTermSchema(canonicalId, decimal),
                  lookups: z
                    .array(
                      z.strictObject({
                        tableEntityId: canonicalId,
                        valueFieldId: canonicalId,
                        band: z
                          .strictObject({
                            fromFieldId: canonicalId,
                            measureFieldId: canonicalId.optional(),
                          })
                          .optional(),
                        match: z
                          .array(
                            z.strictObject({
                              tableKey: canonicalId,
                              recordKey: canonicalId,
                            }),
                          )
                          .min(1)
                          .max(4)
                          .optional(),
                      }),
                    )
                    .min(1)
                    .max(COLLECT_LOOKUP_CAP)
                    .optional(),
                }),
              ]),
              role: z.strictObject({ roleId: canonicalId }).optional(),
              taxCode: z
                .union([
                  z.strictObject({ code: z.string().min(1).max(64) }),
                  z.strictObject({ fieldId: canonicalId }),
                ])
                .optional(),
              copy: map.min(1).optional(),
              words,
            }),
          )
          .min(1)
          .max(8),
      }),
    ]),
  });
  return {
    documentGenerations: z.array(declaration).min(1).max(64).optional(),
  };
}
