import { RecordFact } from './when-then.js';
import { createHash } from 'node:crypto';

import {
  DOCGEN_FILE_PLACES,
  DOCGEN_MORE_LISTS,
} from '../../canonical-model/src/document-generation-schema.js';

import {
  CanonicalIdSchema,
  CanonicalSignedDecimalStringSchema,
  billRulesSchema,
  COLLECT_LOOKUP_CAP,
  collectPriceTermSchema,
  TAX_CODE_PATTERN,
} from '@north-star/canonical-model';
import { z } from 'zod';

/**
 * X5-DOCGEN: the Customize member that lets one record raise another
 * (`docs/design-notes/X5-DOCGEN.md` §2.1). The owner names the button, the
 * record it is pressed on, and what it makes: (a) `create`, one record of
 * another type through that type's own create operation, with mapped header
 * values, a link back and up to 100 mapped lines (slice 1); or (b) `bill`,
 * the source's lines as supplied lines of a receivable invoice (slice 2; this
 * version refuses it by name, S36b).
 *
 * The member names no operation or permission ID: those are derived from the
 * source and target and recorded once, before the change is saved (`ids`, a
 * one-way door). It never names an amount.
 */
const id = CanonicalIdSchema;
const map = z.array(z.strictObject({ from: id, to: id })).max(24);
// A catalog tax code (`TEST-GST`), never an ID: the X1 grammar.
const tax = z.union([
  z.strictObject({ code: z.string().regex(TAX_CODE_PATTERN) }),
  z.strictObject({ fieldId: id }),
]);
const role = z.union([
  z.strictObject({ roleId: id }),
  z.strictObject({
    fieldId: id,
    map: z
      .array(z.strictObject({ value: z.string().min(1).max(60), roleId: id }))
      .min(1)
      .max(12),
  }),
]);
const earned = z.union([
  z.strictObject({ kind: z.literal('field'), fieldId: id }),
  z.strictObject({ kind: z.literal('pressDay') }),
  // BILL-TAKEN-1: the day each quantity was taken; only with `taken` lines.
  z.strictObject({ kind: z.literal('taken') }),
  // HOURS-TO-BILL-1: the last day a line's time was worked; only with `time`.
  z.strictObject({ kind: z.literal('worked') }),
]);
/**
 * OUTSIDE-1-A5: copies of a button that makes a record which say more than from
 * and to. Each stands under a key of its own, so that a reviewer and the
 * database see at once that a change has one.
 */
const answers = z
  .array(
    z.strictObject({
      from: id,
      to: id,
      /** Which answer there each answer of the choice becomes. */
      map: z
        .array(z.strictObject({ from: id, to: id }))
        .min(1)
        .max(100),
    }),
  )
  .min(1)
  .max(24);
const wideCopies = {
  /** RECORD-FOLLOWS-2: copies of a date with a time: into a date its day,
   * into another date with a time the time as well. */
  moments: map.min(1).optional(),
  answers: answers.optional(),
};
/** OUTSIDE-1-A6: a files field, or one kind of file of it. */
const filePlace = z.strictObject({ field: id, kind: id.optional() });
const createLines = z.strictObject({
  from: id,
  to: id,
  map,
  /**
   * DOCUMENT-FROM-SOURCE-1: copy only the lines whose `needed` is
   * more than their `have`, writing the difference `into` a field
   * of the new line ("order only what the job is short of").
   */
  short: z.strictObject({ needed: id, have: id, into: id }).optional(),
  /** SUPPLIER-CREDIT-1: a link on the new line to the line it is of. */
  backLink: id.optional(),
  /** OUTSIDE-1-A5: only the lines with one of these answers. */
  only: z
    .strictObject({ field: id, options: z.array(id).min(1).max(100) })
    .optional(),
  ...wideCopies,
});
export type CreateLinesMember = z.infer<typeof createLines>;

/**
 * INVOICE-WORDS-1: what each drafted line says, written into the text field
 * `into`: the billed row's `own` text when it has any, else the name (and
 * code) of the record it links to. Absent: the line says nothing by itself.
 */
export const LineWordsSchema = z.strictObject({
  into: id,
  own: id.optional(),
  link: z
    .strictObject({ relation: id, name: id, code: id.optional() })
    .optional(),
});
export interface LineWords {
  readonly into: string;
  readonly own?: string | undefined;
  readonly link?:
    | {
        readonly relation: string;
        readonly name: string;
        readonly code?: string | undefined;
      }
    | undefined;
}

const lineSource = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('relation'),
    relation: id,
    amount: id,
    role: role.optional(),
    taxCode: tax.optional(),
    copy: map.optional(),
    words: LineWordsSchema.optional(),
    /**
     * EVERY-LINKED-1: billed in shares of `amount`, up to the percent typed at
     * each press; `deposit` is an amount agreed ahead, taken off in step;
     * `describe` a text field of the invoice line that says the share.
     */
    share: z.strictObject({ deposit: id.optional(), describe: id }).optional(),
    // TOGETHER-1: the customer is a link of each line.
    eachCustomer: z.literal(true).optional(),
    /** A7: refuse line edits while billed (`notOnInvoice`) or issued. */
    lock: z.enum(['notOnInvoice', 'notIssued']).optional(),
  }),
  /**
   * BILL-TAKEN-1: what the lines of `relation` took from stock, once per
   * slip line, times `price` (an amount of the line for one stock unit).
   * `total` is the line's typed total, compared and never billed; `describe`
   * is a text field of the invoice line that says quantity, unit and slip.
   */
  z.strictObject({
    kind: z.literal('taken'),
    relation: id,
    price: id,
    total: id.optional(),
    describe: id.optional(),
    role: role.optional(),
    taxCode: tax.optional(),
    copy: map.optional(),
  }),
  /**
   * HOURS-TO-BILL-1: the time people clocked on the source record, at a
   * selling `rate` per hour: a number of the record, of a record it links to
   * (`via`), or `value` of the one row of an owner-built `table` that names
   * the person (`person`, a link of the row) and equals the record's own
   * values (`match`). `describe` is a text field of the invoice line.
   */
  z.strictObject({
    kind: z.literal('time'),
    rate: z.union([
      z.strictObject({ fieldId: id }),
      z.strictObject({ via: id, fieldId: id }),
      z.strictObject({
        table: id,
        value: id,
        person: id.optional(),
        match: z
          .array(z.strictObject({ table: id, record: id }))
          .min(1)
          .max(4)
          .optional(),
      }),
    ]),
    rounding: z.enum(['exact', 'quarterHourUp']),
    detail: z.enum(['entry', 'person', 'total']),
    /** Only time that ended before the record entered one of these states. */
    approved: z.strictObject({ states: z.array(id).min(1).max(12) }).optional(),
    describe: id,
    role: z.strictObject({ roleId: id }).optional(),
    taxCode: tax.optional(),
  }),
]);

/**
 * BILLABLE-SOURCES-1: one record type whose records are billable (see
 * canonical `DocumentGenerationBillableSource`); `states` make it billable.
 */
/** RATED-SOURCES-1: one lookup in an owner table a calculated price reads. */
export const collectLookup = z
  .strictObject({
    table: id,
    value: id,
    from: id.optional(),
    on: id.optional(),
    match: z
      .array(z.strictObject({ table: id, record: id }))
      .min(1)
      .max(4)
      .optional(),
  })
  .refine(
    (lookup) => lookup.on === undefined || lookup.from !== undefined,
    'A lookup chooses a band by a value only when it names where each band starts.',
  );
const billableSource = z.strictObject({
  entity: id,
  counterparty: id,
  currency: z.union([
    z.strictObject({ fieldId: id }),
    z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
  ]),
  states: z.array(id).min(1).max(12),
  earned: id,
  quantity: z.union([
    z.strictObject({ fieldId: id }),
    z.strictObject({ start: id, end: id }),
  ]),
  price: z.union([
    z.strictObject({ fieldId: id }),
    z.strictObject({ via: id, fieldId: id }),
    // RATED-SOURCES-1: a calculation in the formula language (numbers only:
    // + - x /, min, max, round, if/else) over the record's stored numbers and
    // the values of owner-table lookups. A lookup reads `value` of the row of
    // `table` whose `match` keys equal the record's; with `from`, the row
    // with the largest `from` at or below the record's `on` (absent: the
    // quantity). The expression reads a lookup by its `value` field.
    z.strictObject({
      expression: collectPriceTermSchema(
        id,
        CanonicalSignedDecimalStringSchema,
      ),
      lookups: z.array(collectLookup).min(1).max(COLLECT_LOOKUP_CAP).optional(),
    }),
  ]),
  roleId: id.optional(),
  taxCode: tax.optional(),
  copy: map.min(1).optional(),
  words: LineWordsSchema.optional(),
});

export const RecordedGenerationIdsSchema = z.strictObject({
  stem: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u),
  operationId: id,
  permissionId: id,
});
export type RecordedGenerationIds = z.infer<typeof RecordedGenerationIdsSchema>;

export const DeclareDocumentGenerationSchema = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  schemaVersion: z.literal('v6'),
  /** The button: "Raise repair order". */
  label: z.string().min(1).max(60),
  /** A tenant-built, company-owned record type. */
  source: id,
  /** The source states the button may be used in. */
  gate: z.strictObject({ states: z.array(id).min(1).max(12) }).optional(),
  target: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('create'),
      entity: id,
      /** Required on a tenant target; X5-DOCGEN-3b: optional on a built-in one. */
      backLink: id.optional(),
      header: map,
      ...wideCopies,
      /** OUTSIDE-1-A5: addresses, whole; a line has none. */
      addresses: map.min(1).optional(),
      lines: createLines.optional(),
      /** OUTSIDE-1-A5: more lists, each from one of the source into one of the
       * new record; two of one source list go by one choice of its lines. */
      moreLines: z.array(createLines).min(1).max(DOCGEN_MORE_LISTS).optional(),
      /** MAKE-STOCK-1: one line of the new record, from this record's own
       * fields and links, counted in the unit of the item it links to. */
      ownLine: z
        .strictObject({
          to: id,
          map: map.min(1),
          unit: z.strictObject({ into: id, item: id }).optional(),
        })
        .optional(),
      /**
       * X5-DOCGEN-3a: one record per live line of this source line table;
       * the header map may then copy the line's fields and links.
       */
      perLine: z.strictObject({ relation: id }).optional(),
      /**
       * MANY-MAKERS-1: one record per record that names this one by `link`,
       * is in one of `states` and has none yet; the header map may then copy
       * the linked record's fields and links, and `backLink` names it.
       */
      perLinked: z
        .strictObject({ link: id, states: z.array(id).min(1).max(12) })
        .optional(),
      repeat: z.enum(['once', 'eachPress']).default('once'),
      /** SUPPLIER-CREDIT-1: a date and time of the new record that is the
       * moment the button is pressed. */
      stamp: id.optional(),
      /** RECORD-FOLLOWS-2: the button writes `option` into the choice `field`
       * of the new record. `first`: what the button that is there already and
       * makes the same type writes from now on, where it writes nothing yet. */
      mark: z
        .strictObject({ field: id, option: id, first: id.optional() })
        .optional(),
    }),
    z.strictObject({
      kind: z.literal('bill'),
      document: id,
      counterparty: id,
      currency: z.union([
        z.strictObject({ fieldId: id }),
        z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
      ]),
      lines: lineSource,
      earned,
      fence: z.array(id).max(4).optional(),
      holdStates: z.array(id).max(12).optional(),
      gatherFrom: z.union([z.literal('self'), id]).optional(),
    }),
    // RETURN-CREDIT-1: pressed on a record whose lines take stock (`take`)
    // and are billed; drafts a credit note for what came back. `quantity`
    // and `describe` are a number and a text of the credit note's lines.
    z.strictObject({
      kind: z.literal('credit'),
      document: id,
      take: id,
      quantity: id,
      describe: id.optional(),
    }),
    // CREDIT-AHEAD-1: pressed on a record whose time is billed in advance by
    // a rule that gives back what was not used; drafts that credit note.
    z.strictObject({
      kind: z.literal('unusedTime'),
      document: id,
      describe: id.optional(),
    }),
    // START-UNDO-1: pressed on the record an earlier press was made on:
    // takes back all that press made. `press` is the button or the action;
    // `back`, for an action, the one that leads back.
    z.strictObject({
      kind: z.literal('takeBack'),
      press: id,
      back: id.optional(),
    }),
    // LINES-MOVE-1: moves ticked lines (`lines`, their line table's link) to
    // another open record of the type, or into a new one. `along`: other
    // lines that belong to a ticked one, `by` which link of theirs; `same`:
    // what both records must have alike; `copy`: more that a new one copies.
    z.strictObject({
      kind: z.literal('moveLines'),
      lines: id,
      along: z
        .array(z.strictObject({ lines: id, by: id }))
        .min(1)
        .max(8)
        .optional(),
      same: z.array(id).min(1).max(12).optional(),
      copy: z.array(id).min(1).max(24).optional(),
    }),
    // BILLABLE-SOURCES-1: pressed on a draft invoice (`source`), collects
    // the open billable records of up to 8 types for its customer, currency
    // and period, one line per record, each billed once.
    z.strictObject({
      kind: z.literal('collect'),
      period: z.strictObject({ from: id, to: id }),
      sources: z.array(billableSource).min(1).max(8),
    }),
    // INVOICE-WORDS-1: what the lines of a billing button that is already
    // live say (null: nothing). `billed` is its line table link, or the
    // record type it collects. The button, its amounts and its right stay.
    z.strictObject({
      kind: z.literal('words'),
      button: id,
      billed: id,
      words: LineWordsSchema.nullable(),
    }),
    // SMALL-GAPS-275: the stages in which a record of a live billing button is
    // ready to bill; none takes its list "Ready to bill" away.
    z.strictObject({
      kind: z.literal('ready'),
      button: id,
      states: z.array(id).max(12),
    }),
    // PICK-1: a new draft of a live billing button has the day on which it is
    // made; null: somebody types it before the bill is issued.
    z.strictObject({
      kind: z.literal('dated'),
      button: id,
      day: z.literal('press').nullable(),
    }),
    // FACTS-OF-DATES-1: what must hold of the record for a live button to be
    // there; none takes the condition off.
    z.strictObject({
      kind: z.literal('condition'),
      button: id,
      facts: z.array(RecordFact).max(3),
    }),
    // OUTSIDE-1-A5: which answers the choices that a live button copies become,
    // after one was added.
    z.strictObject({
      kind: z.literal('answers'),
      button: id,
      answers,
    }),
    // OUTSIDE-1-A6: which files a live button takes along, and what a press
    // does when one does not go; no place takes all of it off.
    z.strictObject({
      kind: z.literal('files'),
      button: id,
      files: z
        .array(z.strictObject({ from: filePlace, to: filePlace }))
        .max(DOCGEN_FILE_PLACES),
      whenLeft: z.enum(['stop', 'goOn']).default('stop'),
    }),
    // STAGE-BILLS-1: what the lines of a live billing button are: an agreed
    // total, an extra, never billed, waiting; a difference that is charged on;
    // a deposit that follows them. Null takes all of it off.
    z.strictObject({
      kind: z.literal('rules'),
      button: id,
      rules: billRulesSchema(id).nullable(),
    }),
  ]),
  /** Recorded once before the change is saved; never authored. */
  ids: RecordedGenerationIdsSchema.optional(),
});
export type DeclareDocumentGeneration = z.infer<
  typeof DeclareDocumentGenerationSchema
>;

/** The IDs are the server's, assigned when the change is saved. */
export const GENERATION_IDS_ASSIGNED =
  'Button IDs are assigned when the change is saved.';

const local = (entityId: string) =>
  (entityId.split(':')[1] ?? '')
    .split('.')
    .slice(1)
    .join('.')
    .replace(/^custom_/u, '');

/** Every line table it reads (OUTSIDE-1-A5: several), its first one first. */
export const generationLineTables = (
  target: DeclareDocumentGeneration['target'],
): readonly string[] => {
  const first = generationLineTable(target);
  return [
    ...(first === undefined ? [] : [first]),
    ...(target.kind === 'create'
      ? (target.moreLines ?? []).map(({ from }) => from)
      : []),
  ];
};

/** The line table, or the linked records, a button reads one by one, if any. */
export function generationLineTable(
  target: DeclareDocumentGeneration['target'],
): string | undefined {
  if (target.kind === 'create')
    return (
      target.lines?.from ?? target.perLine?.relation ?? target.perLinked?.link
    );
  return target.kind === 'bill' && target.lines.kind !== 'time'
    ? target.lines.relation
    : undefined;
}

/** A stem in its 64 characters; a longer one keeps its difference as a hash. */
const fitted = (stem: string): string =>
  stem.length <= 64
    ? stem
    : `${stem.slice(0, 55).replace(/_+$/u, '')}_${createHash('sha256').update(stem).digest('hex').slice(0, 8)}`;

/**
 * The stem every derived ID carries: source and target, unprefixed; and, for
 * a second button between the same two types (MANY-MAKERS-1, `beside`), the
 * line table it reads.
 */
export function generationStem(
  patch: DeclareDocumentGeneration,
  beside = false,
): string {
  const to =
    patch.target.kind === 'create'
      ? patch.target.entity
      : patch.target.kind === 'bill' ||
          patch.target.kind === 'credit' ||
          patch.target.kind === 'unusedTime'
        ? patch.target.document
        : undefined;
  // START-UNDO-1: named after the press it undoes, one for each.
  if (patch.target.kind === 'takeBack')
    return fitted(
      `${local(patch.source)}_undo_${local(patch.target.press.replace(':operation.', ':entity.'))}`,
    );
  // LINES-MOVE-1: one for each line table.
  if (patch.target.kind === 'moveLines')
    return fitted(
      `${local(patch.source)}_move_${local(patch.target.lines).replace(/_parent$/u, '')}`,
    );
  const whole =
    to === undefined
      ? `${local(patch.source)}_collect`
      : `${local(patch.source)}_${local(to)}`;
  const table = beside ? generationLineTable(patch.target) : undefined;
  if (table !== undefined)
    return fitted(`${whole}_from_${local(table).replace(/_parent$/u, '')}`);
  const stem = whole.slice(0, 64).replace(/_+$/u, '');
  // HOURS-TO-BILL-1: the same record may bill its lines and its time onto one
  // invoice type, by two buttons.
  if (patch.target.kind === 'bill' && patch.target.lines.kind === 'time')
    return `${stem.slice(0, 59).replace(/_+$/u, '')}_time`;
  // CREDIT-AHEAD-1: beside a credit for goods onto the same credit note.
  return patch.target.kind === 'unusedTime'
    ? `${stem.slice(0, 57).replace(/_+$/u, '')}_unused`
    : stem;
}

/**
 * The IDs of a button, given `taken` operation IDs: the second one between
 * two types is named after its own line table (MANY-MAKERS-1). Whether a
 * second one is allowed is for apply to say, not for its name.
 */
export function deriveGenerationIds(
  patch: DeclareDocumentGeneration,
  taken: (operationId: string) => boolean = () => false,
): RecordedGenerationIds {
  const namespace = patch.source.split(':')[0] ?? '';
  const ids = (stem: string) =>
    RecordedGenerationIdsSchema.parse({
      stem,
      operationId: `${namespace}:operation.custom_${stem}_generate`,
      permissionId: `${namespace}:permission.custom_${stem}_generate`,
    });
  const first = ids(generationStem(patch));
  if (!taken(first.operationId)) return first;
  if (generationLineTable(patch.target))
    return ids(generationStem(patch, true));
  // RECORD-FOLLOWS-2: named after the choice it writes.
  const mark = patch.target.kind === 'create' && patch.target.mark;
  return mark
    ? ids(
        fitted(
          `${generationStem(patch)}_as_${mark.option.split(/[.:]/u).at(-1)!}`,
        ),
      )
    : first;
}

/** Bind the IDs once, before persistence (replay parses them verbatim). */
export function recordGenerationIds(
  patch: DeclareDocumentGeneration,
  taken?: (operationId: string) => boolean,
): DeclareDocumentGeneration {
  // Words on a live button name that button and make nothing of their own.
  return patch.ids ||
    patch.target.kind === 'words' ||
    patch.target.kind === 'ready' ||
    patch.target.kind === 'dated' ||
    patch.target.kind === 'condition' ||
    patch.target.kind === 'answers' ||
    patch.target.kind === 'rules'
    ? patch
    : { ...patch, ids: deriveGenerationIds(patch, taken) };
}

/** An authored member (drafter, screen, HTTP) never carries `ids`. */
export function authoredGenerationIdsProblem(patch: {
  readonly kind: string;
  readonly patches?: readonly { readonly kind: string }[];
}): string | null {
  const members = patch.kind === 'changeSet' ? (patch.patches ?? []) : [patch];
  return members.some(
    (member) =>
      member.kind === 'declareDocumentGeneration' &&
      (member as { ids?: unknown }).ids !== undefined,
  )
    ? GENERATION_IDS_ASSIGNED
    : null;
}
