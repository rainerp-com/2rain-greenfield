import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import {
  BillRulesDraft,
  draftBillRules,
  type BillRuleButton,
} from './bill-rules-draft.js';
import { draftBillDay, type BillDayButton } from './bill-day.js';
import { draftReadyStages, type ReadyButton } from './ready-to-bill-draft.js';
import {
  ButtonWhen,
  draftButtonCondition,
  type ConditionButton,
} from './button-condition-draft.js';
import {
  ButtonAnswers,
  draftButtonAnswers,
  type AnswerButton,
} from './button-answers-draft.js';
import {
  ButtonFiles,
  draftButtonFiles,
  type FileButton,
} from './button-files-draft.js';
import { DOCGEN_MORE_LISTS } from '../../canonical-model/src/document-generation-schema.js';
import {
  shortfallLink,
  shortfallTotalChecker,
  workedOutTotals,
} from '../../canonical-model/src/shortfall-total.js';
import { noteUnreadOffer } from './unread-offers.js';
import { taxLineFieldIds } from '../../canonical-model/src/document-tax.js';
import {
  billStagesOf,
  type BillStage,
  bindOpenItems,
  isOpenItemIssue,
  DOCGEN_PER_LINKED_CAP,
  docgenLineNumberFieldId,
  documentGenerationsOf,
  documentGenerationCopyProblem,
  documentGenerationCurrencyCopy,
  documentGenerationUnfilled,
  builtInGenerationSource,
  generationSourceOf,
  generationTargetOf,
  markFields,
  type VersionedNormalizedApplicationPackage,
  lineStockBindings,
} from '@north-star/canonical-model';
import { z } from 'zod';
import { catalogDefinition } from './catalog-definition.js';

import { SHARE_TEXT_LENGTH } from '../../canonical-model/src/bill-share.js';

import { generationChoiceProblem } from './apply/document-generation.js';
import { isTenantId } from './apply/shared.js';
import { billStagesSentence, chosenStages } from './bill-stage-words.js';
import {
  beforeDiscountWords,
  billedAmountWords,
  discountChoices,
  isDiscount,
  otherAmounts,
  pricedBillCopies,
  takenAmountWords,
  fixedTotalWords,
  takenLineTotals,
  type TakenLineTotal,
  workedOutFrom,
  type DiscountChoice,
} from './priced-bill-copies.js';
import {
  DeclareDocumentGenerationSchema,
  LineWordsSchema,
  type DeclareDocumentGeneration,
  type LineWords,
} from './document-generation.js';
import {
  chosenWords,
  draftButtonWords,
  lineWordsOffer,
  lineWordsSentence,
  type LineWordsOffer,
  type WordedButton,
} from './line-words-draft.js';
import {
  draftPressUndo,
  PressUndoDraft,
  type PressUndoTarget,
} from './press-undo-draft.js';
import {
  draftLineMove,
  LineMoveDraft,
  type LineMoveTarget,
} from './line-move-draft.js';
import { postingRoleLabel } from './open-item-posting.js';
import { relationLabels } from './relation-labels.js';
import {
  draftTimeBilling,
  TimeBillingDraft,
  type TimeBillingTarget,
} from './time-billing-draft.js';
import {
  CollectDraft,
  draftCollect,
  type CollectTarget,
} from './collect-draft.js';

/**
 * CUSTOMIZE-FORMS-2 (X5-DOCGEN §2.1, D13): the catalog the Customize screen
 * form and the AI drafter share for `declareDocumentGeneration`, the button
 * that creates one record from another (a project phase raising a work
 * order). It lists, with the binder's own rules
 * (`documentGenerationProblem`): pairs of company-owned record types you
 * built, the links on the new record that point back, the states the button
 * may be gated to, and for each field or link of the new record (and of a
 * line table) the fields or links it can be copied from on its own. A pair is
 * kept only when apply accepts its first choice. Billing has a separate catalog of eligible invoice mappings. The draft takes
 * only listed IDs, never `ids` and never an amount.
 */

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Row).targetId as string | undefined)
    : undefined;
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export interface GenerationChoice {
  readonly id: string;
  readonly label: string;
  /** An amount in a stored currency: that currency is copied as well. */
  readonly withCurrency?: { readonly from: string; readonly to: string };
  /** RECORD-FOLLOWS-2: a date with a time, copied as such or as its day. */
  readonly timed?: true;
  /** OUTSIDE-1-A5: an address, copied whole. */
  readonly address?: true;
  /** OUTSIDE-1-A5: its answers; each has to become one there. */
  readonly answers?: readonly Answer[];
}
interface Answer {
  readonly id: string;
  readonly label: string;
}

/** One field or link of the new record and what it may be copied from. */
export interface GenerationCopy {
  readonly to: string;
  readonly toLabel: string;
  /** Required on the new record: the button must fill it. */
  readonly required: boolean;
  readonly from: readonly GenerationChoice[];
  /** OUTSIDE-1-A5: of a choice: what an answer may become. */
  readonly answers?: readonly Answer[];
}

export interface DocumentGenerationTarget {
  readonly source: string;
  readonly sourceLabel: string;
  readonly entity: string;
  readonly entityLabel: string;
  /**
   * DOCUMENT-FROM-SOURCE-1: a built-in document its own module offers to a
   * button (a purchase or sales order). It has no link back (the press
   * keeps what was raised from what) and is raised once per record.
   */
  readonly builtIn?: true;
  /**
   * BUILTIN-LINKS-1: the record raises a record of its own type. Its states
   * are only those a new record does not start in; the button must be
   * limited to some of them.
   */
  readonly raisesItself?: true;
  /**
   * MANY-MAKERS-1: a button that makes this from this is there already (its
   * name). One more copies a line table of its own; only those are listed.
   */
  readonly beside?: string;
  /**
   * RECORD-FOLLOWS-2: the choices a button can write into what it makes. Beside
   * a button that makes the whole of the same ("whole"), each writes its own:
   * `writes` is what the first one writes, null where it writes nothing yet.
   */
  readonly marks?: readonly {
    readonly field: string;
    readonly label: string;
    /** The new record cannot be saved without it. */
    readonly required: boolean;
    readonly options: readonly GenerationChoice[];
  }[];
  readonly whole?: { readonly writes: string | null };
  /**
   * MANY-MAKERS-1: made not from the record the button is on but for each
   * record that names it by `link`, while that one is in a ticked stage. The
   * links back name that record, and copies may read either of the two.
   */
  readonly forEach?: {
    readonly link: string;
    readonly linkLabel: string;
    readonly entityLabel: string;
    readonly states: readonly GenerationChoice[];
  };
  readonly backLinks: readonly GenerationChoice[];
  /** The source's lifecycle states the button may be limited to. */
  readonly states: readonly GenerationChoice[];
  readonly header: readonly GenerationCopy[];
  readonly lineTables: readonly {
    readonly from: string;
    readonly fromLabel: string;
    readonly to: string;
    readonly toLabel: string;
    readonly copies: readonly GenerationCopy[];
    /**
     * DOCUMENT-FROM-SOURCE-1: copy only the lines short of what they need.
     * Each entry is a field of the new line the difference may go into, with
     * the stored numbers of the source line that can each be copied into it:
     * any two of them are what a line needs and what it has. Absent when no
     * field takes two numbers. COPY-LEFT-1: `totals` are figures worked out
     * from the records that link to the line; one of them may be what it has.
     */
    readonly short?: readonly (GenerationChoice & {
      readonly numbers: readonly GenerationChoice[];
      /** `link`: what the button writes into the new line so that it counts. */
      readonly totals?: readonly (GenerationChoice & {
        readonly link?: string;
      })[];
    })[];
    /** OUTSIDE-1-A5: the choices of the source line that may say which lines
     * go into this list. */
    readonly choices?: readonly (Answer & {
      readonly answers: readonly Answer[];
    })[];
  }[];
}

const id = z.string().min(1).max(200);
const pairs = z.array(z.strictObject({ from: id, to: id })).max(24);

/** OUTSIDE-1-A5: what each answer of a copied choice (`to`) becomes. */
const answersOf = z
  .array(
    z.strictObject({
      to: id,
      map: z.array(z.strictObject({ from: id, to: id })).max(100),
    }),
  )
  .max(24);
/** Only the lines with one of these answers in this choice of theirs. */
const onlyLines = z.strictObject({
  field: id,
  options: z.array(id).max(100),
});
const copiedList = z.strictObject({
  from: id,
  to: id,
  copy: pairs,
  answers: answersOf.optional(),
  only: onlyLines.optional(),
  // DOCUMENT-FROM-SOURCE-1: only the lines whose needed is more than
  // their have, the difference copied into `into`.
  onlyShort: z.strictObject({ needed: id, have: id, into: id }).optional(),
});
const moreLines = z.array(copiedList).max(DOCGEN_MORE_LISTS);

const ForEachLinked = z.strictObject({
  link: id,
  states: z.array(id).max(12),
});

/** The listed offer a choice names: its pair, and its link when it has one. */
export const generationTargetFor = <T extends DocumentGenerationTarget>(
  targets: readonly T[],
  source: string,
  entity: string,
  link?: string,
): T | undefined =>
  targets.find(
    (t) =>
      t.source === source && t.entity === entity && t.forEach?.link === link,
  );

const GenerationMark = z.strictObject({
  field: id,
  option: id,
  first: id.optional(),
});

/**
 * The drafted choice. Its keys are flat (`raiseFrom`, `creates`) because the
 * drafter's tool schema refuses a key that is an object in one kind and text
 * in another (`source`, `target`).
 */
export const DocumentGenerationDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  raiseFrom: id,
  creates: id,
  // Empty reaches the draft's own sentence (Choose the link ...).
  backLink: z.string().max(200),
  whenStates: z.array(id).min(1).max(12).optional(),
  copy: pairs,
  answers: answersOf.optional(),
  copyLines: copiedList.optional(),
  // OUTSIDE-1-A5: more lists beside the first one.
  moreLines: moreLines.optional(),
  repeat: z.enum(['once', 'eachPress']).optional(),
  // MANY-MAKERS-1: one for each record that links here, in these stages.
  forEachLinked: ForEachLinked.optional(),
  // RECORD-FOLLOWS-2: a choice it writes, and what the first button writes.
  writesChoice: GenerationMark.optional(),
});
export type DocumentGenerationChoice = z.infer<typeof DocumentGenerationDraft>;

export { catalogDefinition };

export function documentGenerationTargets(
  source: unknown,
): DocumentGenerationTarget[] {
  let def: VersionedNormalizedApplicationPackage;
  try {
    def = catalogDefinition(source);
  } catch {
    noteUnreadOffer();
    return [];
  }
  if (def.languageVersion !== 'v6') return [];
  const problemFor = shortfallTotalChecker(def);
  const entities = new Map(
    rows(source, 'entities').map((e) => [String(e.entityId), e]),
  );
  const label = (entityId: string) =>
    String(entities.get(entityId)?.label ?? entityId);
  const relations = rows(source, 'relations').filter(active);
  const fields = rows(source, 'fields').filter(active);
  const linkLabel = relationLabels(source);
  const timed = new Set(
    fields
      .filter(
        (f) => (f.fieldType as Row | undefined)?.kind === 'dateTimeFieldType',
      )
      .map((f) => String(f.fieldId)),
  );
  const addresses = new Set(
    fields
      .filter(
        (f) => (f.fieldType as Row | undefined)?.kind === 'addressFieldType',
      )
      .map((f) => String(f.fieldId)),
  );
  const answers = new Map(
    fields.flatMap((f) => {
      const type = f.fieldType as Row | undefined;
      return type?.kind === 'enumFieldType'
        ? [
            [
              String(f.fieldId),
              rows(type, 'options').map((one) => ({
                id: String(one.optionId),
                label: String(one.label),
              })),
            ] as const,
          ]
        : [];
    }),
  );
  const lineTablesOf = (headerId: string) =>
    relations.filter(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === headerId,
    );
  const isLine = (entityId: string) =>
    relations.some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        targetOf(r.sourceEntity) === entityId,
    );
  const headers = [...entities.values()]
    .filter(
      (e) =>
        active(e) &&
        isTenantId(String(e.entityId)) &&
        /:entity\.custom_/u.test(String(e.entityId)) &&
        e.companyOwnership === 'entityOwned' &&
        !isLine(String(e.entityId)),
    )
    .map((e) => String(e.entityId));
  // RECORD-FOLLOWS-1: a line makes one record of a type the owner built, once.
  const lineSources = [...entities.keys()].filter(
    (id) =>
      active(entities.get(id)) &&
      /:entity\.custom_/u.test(id) &&
      entities.get(id)?.companyOwnership === 'entityOwned' &&
      isLine(id),
  );
  // DOCUMENT-FROM-SOURCE-1: built-in documents their own module admits
  // (`generationTarget`), with the fields a button may fill.
  const admitted = new Map(
    [...entities.values()]
      .filter((e) => active(e) && !/:entity\.custom_/u.test(String(e.entityId)))
      .flatMap((e) => {
        const admission = generationTargetOf(def, String(e.entityId));
        return admission ? [[String(e.entityId), admission] as const] : [];
      }),
  );
  /** Every field and reference link of a holder, as a copy end. */
  const ends = (entityId: string): GenerationChoice[] => [
    ...fields
      .filter((f) => targetOf(f.entity) === entityId)
      .map((f) => ({ id: String(f.fieldId), label: String(f.label) })),
    ...relations
      .filter(
        (r) =>
          r.ownership === 'reference' && targetOf(r.sourceEntity) === entityId,
      )
      .map((r) => ({
        id: String(r.relationId),
        label: linkLabel(String(r.relationId)),
      })),
  ];
  /** The copies into `to` from `from` (and from `also`, then each is named by
   * its record type), each accepted on its own; undefined
   * when a required field or link of `to` can be filled from nothing. */
  const copiesOf = (
    from: string,
    to: string,
    skip: ReadonlySet<string>,
    allowed?: ReadonlySet<string>,
    also?: string,
    /** OUTSIDE-1-A5: choices, addresses and dates with a time too. */
    wide = false,
  ): GenerationCopy[] | undefined => {
    const into = { entityId: to, label: label(to) };
    const unfilled = documentGenerationUnfilled(def, into, skip);
    const required = new Set([...unfilled.fields, ...unfilled.links]);
    const copies = ends(to)
      .filter((end) => !skip.has(end.id) && (!allowed || allowed.has(end.id)))
      .map((end) => ({
        to: end.id,
        toLabel: end.label,
        required: required.has(end.id),
        ...(wide && answers.has(end.id) && { answers: answers.get(end.id)! }),
        from: [from, ...(also ? [also] : [])].flatMap((holder) =>
          ends(holder).flatMap((candidate) => {
            const holders = [
              { entityId: holder, label: label(holder) },
              into,
            ] as const;
            const pair = { from: candidate.id, to: end.id };
            if (
              documentGenerationCopyProblem(
                def,
                pair,
                holders[0],
                holders[1],
                skip,
                !!allowed,
                wide,
              ) !== null
            )
              return [];
            const currency = documentGenerationCurrencyCopy(
              def,
              pair,
              holders[0],
              holders[1],
            );
            // The currency copy must itself be a listed copy.
            if (
              currency &&
              documentGenerationCopyProblem(
                def,
                currency,
                holders[0],
                holders[1],
                skip,
                !!allowed,
              ) !== null
            )
              return [];
            return [
              {
                ...candidate,
                ...(also && {
                  label: `${candidate.label} of the ${label(holder)}`,
                }),
                ...(currency && { withCurrency: currency }),
                ...(timed.has(candidate.id) && { timed: true as const }),
                ...(addresses.has(candidate.id) && { address: true as const }),
                ...(answers.has(candidate.id) && {
                  answers: answers.get(candidate.id)!,
                }),
              },
            ];
          }),
        ),
      }))
      .filter((copy) => copy.from.length > 0);
    const offered = new Set(copies.map((c) => c.to));
    return [...required].every((r) => offered.has(r)) ? copies : undefined;
  };
  /** RECORD-FOLLOWS-2: the choices a button may write into a new record. */
  const marksOf = (entityId: string) =>
    markFields(def, entityId).map(({ fieldId, label: name, options }) => ({
      field: fieldId,
      label: name,
      required: fields.some((f) => f.fieldId === fieldId && mustBeGiven(f)),
      options: options.map((one) => ({ id: one.optionId, label: one.label })),
    }));
  const machineStates = (entityId: string): GenerationChoice[] => {
    const machine = rows(source, 'stateMachines').find(
      (m) => active(m) && targetOf(m.entity) === entityId,
    );
    return rows(machine, 'states').map((s) => ({
      id: String(s.stateId),
      label: String(s.label ?? s.stateId),
    }));
  };
  /** The stored numbers of a line, for what it needs and what it has. */
  const numbersOf = (lineId: string): GenerationChoice[] =>
    fields
      .filter(
        (f) =>
          targetOf(f.entity) === lineId &&
          ['exactDecimalFieldType', 'quantityFieldType'].includes(
            String((f.fieldType as Row | undefined)?.kind),
          ),
      )
      .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
  const shortOf = (
    fromLines: string,
    toLines: string,
    copies: readonly GenerationCopy[],
  ) => {
    const numbers = numbersOf(fromLines);
    const figures = workedOutTotals(def, fromLines);
    const into = copies.flatMap((c) => {
      const from = numbers.filter((n) =>
        c.from.some((f) => f.id === n.id && !f.withCurrency),
      );
      const field = fields.find((f) => f.fieldId === c.to);
      const totals =
        from.length && field
          ? figures
              .filter(
                ({ fieldId }) =>
                  problemFor(fromLines, fieldId, {
                    label: c.toLabel,
                    fieldType: field.fieldType,
                  }) === null,
              )
              .map((one) => {
                const link = shortfallLink(def, one.fieldId, toLines, c.to);
                return {
                  id: one.fieldId,
                  label: one.label,
                  ...(link && { link }),
                };
              })
          : [];
      const stored = numbers.filter((n) => c.from.some((f) => f.id === n.id));
      return stored.length >= 2 || totals.length
        ? [
            {
              id: c.to,
              label: c.toLabel,
              numbers: stored,
              ...(totals.length && { totals }),
            },
          ]
        : [];
    });
    return into.length ? into : undefined;
  };
  const lineTablesFor = (
    sourceId: string,
    toTables: readonly Row[],
    allowed?: ReadonlySet<string>,
  ) =>
    lineTablesOf(sourceId).flatMap((fromTable) =>
      toTables.flatMap((toTable) => {
        const fromLines = String(targetOf(fromTable.sourceEntity));
        const toLines = String(targetOf(toTable.sourceEntity));
        const copies = copiesOf(
          fromLines,
          toLines,
          new Set([
            String(toTable.relationId),
            docgenLineNumberFieldId(toLines),
          ]),
          allowed,
          undefined,
          !allowed,
        );
        const choices = allowed
          ? []
          : ends(fromLines).flatMap((one) =>
              answers.get(one.id)?.length
                ? [{ ...one, answers: answers.get(one.id)! }]
                : [],
            );
        const short = copies?.length
          ? shortOf(fromLines, toLines, copies)
          : undefined;
        return copies?.length
          ? [
              {
                from: String(fromTable.relationId),
                fromLabel: label(fromLines),
                to: String(toTable.relationId),
                toLabel: label(toLines),
                copies,
                ...(short && { short }),
                ...(choices.length && { choices }),
              },
            ]
          : [];
      }),
    );
  /** The links on the new record that point back to the source. */
  const backLinksOf = (sourceId: string, entityId: string) =>
    relations
      .filter(
        (r) =>
          active(r) &&
          r.ownership === 'reference' &&
          targetOf(r.sourceEntity) === entityId &&
          targetOf(r.targetEntity) === sourceId,
      )
      .map((r) => ({
        id: String(r.relationId),
        label: linkLabel(String(r.relationId)),
      }));
  /** BUILTIN-LINKS-1: the states a record moves on to (not its first). */
  const laterStates = (entityId: string): GenerationChoice[] => {
    const machine = rows(source, 'stateMachines').find(
      (m) => active(m) && targetOf(m.entity) === entityId,
    );
    const initial = targetOf(machine?.initialState);
    return machineStates(entityId).filter((s) => s.id !== initial);
  };
  /**
   * BUILTIN-LINKS-2 (review S1): from a built-in source only the line copies
   * that keep a quantity's unit, as the binder (`docgenLineUnit`) requires:
   * the item into the item, the unit into the unit, the declared quantity
   * only into the declared quantity; a line table whose quantity cannot keep
   * its unit is not offered.
   */
  const keepUnits = (
    sourceId: string,
    admission: NonNullable<ReturnType<typeof generationTargetOf>>,
    tables: ReturnType<typeof lineTablesFor>,
  ): ReturnType<typeof lineTablesFor> => {
    if (!builtInGenerationSource(def, sourceId)) return tables;
    const declared = generationSourceOf(def, sourceId)?.lines;
    const t = admission.lines?.quantity;
    return tables.flatMap((table) => {
      if (declared?.relation !== table.from) return [];
      const s = declared.quantity;
      if (!t) return [table];
      if (
        'itemBaseUnitFieldId' in s.unit &&
        ('fieldId' in t.unit ||
          s.unit.itemBaseUnitFieldId !== t.unit.itemBaseUnitFieldId)
      )
        return [];
      const pin = new Map<string, string>([
        [t.itemFieldId, s.itemFieldId],
        [t.fieldId, s.fieldId],
        ...('fieldId' in s.unit && 'fieldId' in t.unit
          ? [[t.unit.fieldId, s.unit.fieldId] as const]
          : []),
      ]);
      const copies = table.copies
        .map((c) => ({
          ...c,
          from: c.from.filter((f) =>
            pin.has(c.to)
              ? f.id === pin.get(c.to)
              : f.id !== s.fieldId && f.id !== s.itemFieldId,
          ),
        }))
        .filter((c) => c.from.length > 0);
      if (
        table.copies.some(
          (c) => c.required && !copies.some((k) => k.to === c.to),
        )
      )
        return [];
      // The shortfall copies a difference of two numbers, neither of which
      // is known to be counted in the line's unit: not offered here.
      return [
        {
          from: table.from,
          fromLabel: table.fromLabel,
          to: table.to,
          toLabel: table.toLabel,
          copies,
        },
      ];
    });
  };
  /** DOCUMENT-FROM-SOURCE-1: a built-in document its module admits. */
  const builtInTarget = (
    sourceId: string,
    entityId: string,
    admission: NonNullable<ReturnType<typeof generationTargetOf>>,
  ): DocumentGenerationTarget | undefined => {
    const header = copiesOf(
      sourceId,
      entityId,
      new Set(admission.stamp ?? []),
      new Set(admission.fields),
    );
    if (!header) return undefined;
    const lineTables = admission.lines
      ? keepUnits(
          sourceId,
          admission,
          lineTablesFor(
            sourceId,
            lineTablesOf(entityId).filter(
              (r) => r.relationId === admission.lines!.relation,
            ),
            new Set(admission.lines.fields),
          ),
        )
      : [];
    const target: DocumentGenerationTarget = {
      source: sourceId,
      sourceLabel: label(sourceId),
      entity: entityId,
      entityLabel: label(entityId),
      builtIn: true,
      // BUILTIN-LINKS-1: an owner link on the built-in document to the
      // source may carry the way back (optional: the once-store keeps it).
      backLinks: backLinksOf(sourceId, entityId),
      states: machineStates(sourceId),
      header,
      lineTables,
    };
    // Apply must accept the first choice (the record-level rules).
    return accepted(target, {
      kind: 'declareDocumentGeneration',
      label: `Create ${target.entityLabel}`.slice(0, 60),
      raiseFrom: sourceId,
      creates: entityId,
      backLink: '',
      ...firstCopies(header.filter((c) => c.required)),
    });
  };
  const buttons = documentGenerationsOf(def);
  /**
   * The target when apply accepts its first choice. MANY-MAKERS-1: beside a
   * button that is there already, with the line tables that are free.
   */
  const accepted = (
    target: DocumentGenerationTarget,
    first: DocumentGenerationChoice,
  ): DocumentGenerationTarget | undefined => {
    const fits = (choice: DocumentGenerationChoice) =>
      generationChoiceProblem(def, documentGenerationMember(target, choice)) ===
      null;
    const there = buttons.find(
      (g) =>
        g.sourceEntityId === target.source &&
        g.target.kind === 'create' &&
        g.target.entityId === target.entity,
    );
    if (!there) return fits(first) ? target : undefined;
    const lineTables = target.lineTables.filter((table) => {
      const required = table.copies.filter((c) => c.required);
      return fits({
        ...first,
        label: secondButtonName(target, table),
        copyLines: {
          from: table.from,
          to: table.to,
          ...firstCopies(required.length ? required : table.copies.slice(0, 1)),
        },
      });
    });
    const whole = besideWhole(target, first, there, fits);
    return lineTables.length || whole
      ? { ...target, lineTables, beside: there.label, ...whole }
      : undefined;
  };
  /** RECORD-FOLLOWS-2: a second button that makes the whole of the same, told
   * apart by a choice no other button writes. */
  const besideWhole = (
    { source: sourceId, entity, marks }: DocumentGenerationTarget,
    first: DocumentGenerationChoice,
    there: (typeof buttons)[number],
    fits: (choice: DocumentGenerationChoice) => boolean,
  ): Pick<DocumentGenerationTarget, 'marks' | 'whole'> | undefined => {
    const written = buttons.flatMap((g) =>
      g.sourceEntityId === sourceId &&
      g.target.kind === 'create' &&
      g.target.entityId === entity &&
      g.target.mark
        ? [g.target.mark]
        : [],
    );
    const own = there.target.kind === 'create' ? there.target.mark : undefined;
    const free = (marks ?? []).flatMap((mark) => {
      if (own && own.fieldId !== mark.field) return [];
      const options = mark.options.filter(
        (one) => !written.some(({ optionId }) => optionId === one.id),
      );
      const [option, other] = options;
      return option &&
        (own || other) &&
        fits({
          ...first,
          label: `${first.label.slice(0, 50)} (${option.label.slice(0, 7)})`,
          writesChoice: {
            field: mark.field,
            option: option.id,
            ...(own ? {} : { first: other!.id }),
          },
        })
        ? [{ ...mark, options }]
        : [];
    });
    return free.length
      ? {
          marks: free,
          whole: {
            writes: own
              ? ((marks ?? [])
                  .flatMap(({ options }) => options)
                  .find(({ id: one }) => one === own.optionId)?.label ?? null)
              : null,
          },
        }
      : undefined;
  };
  const targets: DocumentGenerationTarget[] = [];
  // BUILTIN-LINKS-1: a record type may raise its own type (a link on it to
  // itself is the way back); the binder then asks for a gate that excludes
  // the state a new record starts in, which the first trial below omits, so
  // the pair is tried with every state but that one.
  // BUILTIN-LINKS-2: a built-in company document (the sales order) may be
  // the source too, by the binder's own shape rule.
  const builtInSources = [...entities.keys()].filter((entityId) =>
    builtInGenerationSource(def, entityId),
  );
  for (const sourceId of [...headers, ...builtInSources, ...lineSources])
    for (const entityId of [...headers, ...admitted.keys()]) {
      const admission = admitted.get(entityId);
      if (admission) {
        if (sourceId === entityId || lineSources.includes(sourceId)) continue;
        const target = builtInTarget(sourceId, entityId, admission);
        if (target) targets.push(target);
        continue;
      }
      const backLinks = backLinksOf(sourceId, entityId);
      if (!backLinks.length) continue;
      // The back links are filled by the button itself.
      const marks = marksOf(entityId).filter(({ options }) => options.length);
      // One the new record cannot do without is written by the button.
      const needed = marks.find((one) => one.required);
      const back = backLinks.map((b) => b.id);
      const headerOf = (skip: readonly string[]) =>
        copiesOf(
          sourceId,
          entityId,
          new Set([...back, ...skip]),
          undefined,
          undefined,
          true,
        );
      // OUTSIDE-1-A5: or copied from a choice of the record, by the button's
      // maker's choice (`markChoiceProblem`).
      const header =
        headerOf([])?.map((copy) =>
          copy.to === needed?.field ? { ...copy, required: false } : copy,
        ) ??
        (needed && headerOf([needed.field]));
      if (!header) continue;
      const lineTables = lineTablesFor(sourceId, lineTablesOf(entityId));
      const target: DocumentGenerationTarget = {
        source: sourceId,
        sourceLabel: label(sourceId),
        entity: entityId,
        entityLabel: label(entityId),
        backLinks,
        states: machineStates(sourceId),
        header,
        lineTables,
        ...(marks.length ? { marks: needed ? [needed] : marks } : {}),
      };
      // The record-level rules (create and update operations, grants, the
      // record page and its room, a button already there): apply must accept
      // the first choice.
      const self = sourceId === entityId;
      const settled = self ? laterStates(sourceId) : undefined;
      if (self && !settled?.length) continue;
      const offered = accepted(target, {
        kind: 'declareDocumentGeneration',
        label: `Create ${target.entityLabel}`.slice(0, 60),
        raiseFrom: sourceId,
        creates: entityId,
        backLink: backLinks[0]!.id,
        ...firstCopies(header.filter((c) => c.required)),
        ...(settled && { whenStates: settled.map((s) => s.id) }),
        ...(needed && {
          writesChoice: {
            field: needed.field,
            option: needed.options[0]!.id,
          },
        }),
      });
      if (offered)
        targets.push(
          self ? { ...offered, states: settled!, raisesItself: true } : offered,
        );
    }
  // MANY-MAKERS-1: a record that others name makes one for each of them.
  for (const link of relations) {
    const linked = String(targetOf(link.sourceEntity));
    const sourceId = String(targetOf(link.targetEntity));
    if (
      link.ownership !== 'reference' ||
      linked === sourceId ||
      !headers.includes(linked) ||
      !headers.includes(sourceId)
    )
      continue;
    const states = machineStates(linked);
    if (!states.length) continue;
    for (const entityId of headers) {
      const backLinks = backLinksOf(linked, entityId);
      if (!backLinks.length || entityId === linked || entityId === sourceId)
        continue;
      const header = copiesOf(
        linked,
        entityId,
        new Set(backLinks.map((b) => b.id)),
        undefined,
        sourceId,
        true,
      );
      if (!header) continue;
      const target: DocumentGenerationTarget = {
        source: sourceId,
        sourceLabel: label(sourceId),
        entity: entityId,
        entityLabel: label(entityId),
        forEach: {
          link: String(link.relationId),
          linkLabel: linkLabel(String(link.relationId)),
          entityLabel: label(linked),
          states,
        },
        backLinks,
        states: machineStates(sourceId),
        header,
        lineTables: [],
      };
      const trial = documentGenerationMember(target, {
        kind: 'declareDocumentGeneration',
        label: forEachName(target),
        raiseFrom: sourceId,
        creates: entityId,
        backLink: backLinks[0]!.id,
        ...firstCopies(header.filter((c) => c.required)),
        forEachLinked: {
          link: String(link.relationId),
          states: [states.at(-1)!.id],
        },
      });
      if (generationChoiceProblem(def, trial) === null) targets.push(target);
    }
  }
  return targets.sort((a, b) =>
    `${a.sourceLabel} ${a.entityLabel}`.localeCompare(
      `${b.sourceLabel} ${b.entityLabel}`,
    ),
  );
}

/** What the form suggests for a second button, told apart from the first. */
export const secondButtonName = (
  target: Pick<DocumentGenerationTarget, 'entityLabel'>,
  table: DocumentGenerationTarget['lineTables'][number] | undefined,
): string =>
  `Create ${target.entityLabel.toLowerCase()} from ${(table?.fromLabel ?? 'lines').toLowerCase()}`.slice(
    0,
    60,
  );
export const forEachName = (target: DocumentGenerationTarget): string =>
  `Create ${target.entityLabel.toLowerCase()} for each ${target.forEach!.entityLabel.toLowerCase()}`.slice(
    0,
    60,
  );

/** The first copy of each, with a partner for every answer, to try a pair. */
const firstCopies = (copies: readonly GenerationCopy[]) => {
  const answers = copies.flatMap(({ to, from, answers: into }) =>
    from[0]?.answers && into?.length
      ? [
          {
            to,
            map: from[0].answers.map((one) => ({
              from: one.id,
              to: into[0]!.id,
            })),
          },
        ]
      : [],
  );
  return {
    copy: copies.map((c) => ({ from: c.from[0]!.id, to: c.to })),
    ...(answers.length && { answers }),
  };
};

/** The chosen copies, each kind under the key the change has for it. */
function sorted(
  copies: readonly GenerationCopy[],
  chosen: readonly { from: string; to: string }[],
  answers: DocumentGenerationChoice['answers'] = [],
) {
  const fromOf = ({ from, to }: { from: string; to: string }) =>
    copies.find((copy) => copy.to === to)?.from.find((one) => one.id === from);
  const moments = chosen.filter((one) => fromOf(one)?.timed);
  const addresses = chosen.filter((one) => fromOf(one)?.address);
  const choices = chosen.filter((one) => fromOf(one)?.answers);
  return {
    plain: chosen.filter(
      (one) => ![moments, addresses, choices].some((l) => l.includes(one)),
    ),
    wide: {
      ...(moments.length && { moments }),
      ...(addresses.length && { addresses }),
      ...(choices.length && {
        answers: choices.map((one) => ({
          ...one,
          map: answers.find(({ to }) => to === one.to)?.map ?? [],
        })),
      }),
    },
  };
}

function documentGenerationMember(
  target: DocumentGenerationTarget,
  choice: DocumentGenerationChoice,
): DeclareDocumentGeneration {
  const header = sorted(target.header, choice.copy, choice.answers);
  const listOf = (list: z.infer<typeof copiedList>) => {
    const table = target.lineTables.find(
      (one) => one.from === list.from && one.to === list.to,
    );
    const { plain, wide } = sorted(
      table?.copies ?? [],
      list.copy,
      list.answers,
    );
    // COPY-LEFT-1: the new line names its line, so that the figure counts it.
    const link = table?.short
      ?.find((one) => one.id === list.onlyShort?.into)
      ?.totals?.find((one) => one.id === list.onlyShort?.have)?.link;
    return {
      from: list.from,
      to: list.to,
      map: plain,
      ...(list.onlyShort && { short: list.onlyShort }),
      ...(link && { backLink: link }),
      ...(list.only && { only: list.only }),
      ...wide,
    };
  };
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: choice.label,
    source: target.source,
    ...(choice.whenStates && { gate: { states: choice.whenStates } }),
    target: {
      kind: 'create',
      entity: target.entity,
      // A built-in document has no link back (`builtIn`).
      ...(choice.backLink && { backLink: choice.backLink }),
      header: header.plain,
      ...header.wide,
      ...(choice.copyLines && { lines: listOf(choice.copyLines) }),
      ...(choice.moreLines?.length && {
        moreLines: choice.moreLines.map(listOf),
      }),
      ...(choice.forEachLinked && { perLinked: choice.forEachLinked }),
      repeat: choice.repeat ?? 'once',
      ...(choice.writesChoice && { mark: choice.writesChoice }),
    },
  });
}

/** RECORD-FOLLOWS-2: why the choice it writes does not fit, or null. */
function markChoiceProblem(
  { marks = [], whole, beside, entityLabel }: DocumentGenerationTarget,
  { writesChoice: mark, copyLines, copy }: DocumentGenerationChoice,
): string | null {
  const needed = marks.find((one) => one.required);
  if (!mark)
    return needed && !copy.some(({ to }) => to === needed.field)
      ? `Say what the button writes into ${needed.label}: required on ${entityLabel}.`
      : null;
  if (copyLines)
    return `A button that copies lines writes no choice of its own. Choose No lines, or write nothing.`;
  const field = marks.find((one) => one.field === mark.field);
  const listed = (option: string | undefined) =>
    field?.options.some((one) => one.id === option);
  if (!field || !listed(mark.option))
    return `Choose what the button writes from the listed choices of ${entityLabel}: ${marks.map((one) => `${one.label} (${one.options.map((o) => o.label).join(', ')})`).join('; ')}.`;
  if (whole && whole.writes === null) {
    if (!listed(mark.first) || mark.first === mark.option)
      return `Say what “${beside!}” writes into ${field.label} from now on, and another choice than this button.`;
  } else if (mark.first !== undefined)
    return 'Only a button that writes nothing yet is given a choice here.';
  return null;
}

/** Every copy listed, no field filled twice, every required one filled. */
function copiesProblem(
  copies: readonly GenerationCopy[],
  chosen: readonly { from: string; to: string }[],
  into: string,
  answers: DocumentGenerationChoice['answers'] = [],
): string | null {
  const seen = new Set<string>();
  const label = (id: string) => copies.find((c) => c.to === id)?.toLabel ?? id;
  for (const pair of chosen) {
    const copy = copies.find((c) => c.to === pair.to);
    if (!copy) return `Choose a listed field or link of ${into} to copy into.`;
    if (seen.has(pair.to))
      return `${into} has two values copied into ${copy.toLabel}.`;
    seen.add(pair.to);
    const from = copy.from.find((f) => f.id === pair.from);
    if (!from)
      return `${copy.toLabel} on ${into} can be copied only from ${copy.from.map((f) => f.label).join(', ')}.`;
    if (from.answers) {
      const map = answers.find(({ to }) => to === pair.to)?.map ?? [];
      const open = from.answers.filter(
        (one) => !map.some((given) => given.from === one.id),
      );
      if (open.length)
        return `Say what ${open.map((one) => `“${one.label}”`).join(', ')} of ${from.label} becomes in ${copy.toLabel} on ${into}: ${(copy.answers ?? []).map((one) => one.label).join(', ')}.`;
    }
    const currency = from.withCurrency;
    if (
      currency &&
      !chosen.some((p) => p.from === currency.from && p.to === currency.to)
    )
      return `Copy ${label(currency.to)} into ${into} as well: ${copy.toLabel} is an amount in that currency.`;
  }
  const missing = copies.filter((c) => c.required && !seen.has(c.to));
  return missing.length
    ? `Copy a value into ${missing.map((c) => c.toLabel).join(', ')}: required on ${into}.`
    : null;
}

/**
 * The `declareDocumentGeneration` member for a listed choice, in the
 * member's own key order. Anything not listed is refused here, before apply.
 */
export function draftDocumentGeneration(
  targets: readonly DocumentGenerationTarget[],
  input: unknown,
): DeclareDocumentGeneration {
  const choice = DocumentGenerationDraft.parse(input);
  const target = generationTargetFor(
    targets,
    choice.raiseFrom,
    choice.creates,
    choice.forEachLinked?.link,
  );
  if (!target)
    throw new Error(
      'Choose a listed pair of company-owned record types: one you built, and one you built with a link back or a listed built-in document.',
    );
  const { forEach } = target;
  if (forEach) {
    const chosen = choice.forEachLinked!.states;
    if (
      !chosen.length ||
      new Set(chosen).size !== chosen.length ||
      chosen.some((s) => !forEach.states.some((x) => x.id === s))
    )
      throw new Error(
        `Choose the stages of ${forEach.entityLabel} in which it gets a ${target.entityLabel}: ${forEach.states.map((s) => s.label).join(', ')}.`,
      );
    if (choice.copyLines || choice.repeat === 'eachPress')
      throw new Error(
        `A button that makes a ${target.entityLabel} for each ${forEach.entityLabel} copies no lines, and makes one only where there is none yet.`,
      );
  } else if (
    target.beside !== undefined &&
    !choice.copyLines &&
    !(target.whole && choice.writesChoice)
  )
    throw new Error(
      `“${target.beside}” makes a ${target.entityLabel} from a ${target.sourceLabel} already. ${[
        ...(target.whole
          ? [
              `Say what this second button writes into a choice of the ${target.entityLabel}: ${target.marks!.map((m) => m.label).join(', ')}.`,
            ]
          : []),
        ...(target.lineTables.length
          ? [
              `Choose lines of its own for this second button: ${target.lineTables.map((l) => l.fromLabel).join(', ')}.`,
            ]
          : []),
      ].join(' Or: ')}`,
    );
  const marked = markChoiceProblem(target, choice);
  if (marked) throw new Error(marked);
  if (target.builtIn) {
    if (
      choice.backLink !== '' &&
      !target.backLinks.some((b) => b.id === choice.backLink)
    )
      throw new Error(
        target.backLinks.length
          ? `Leave the link back empty, or choose a link on ${target.entityLabel} that points back to the ${target.sourceLabel}: ${target.backLinks.map((b) => b.label).join(', ')}.`
          : `A ${target.entityLabel} has no link back; leave the link empty. Pressing again names the ${target.entityLabel} it made.`,
      );
    if (choice.repeat === 'eachPress')
      throw new Error(
        `A button raises a ${target.entityLabel} once per ${target.sourceLabel}.`,
      );
  } else if (!target.backLinks.some((b) => b.id === choice.backLink))
    throw new Error(
      `Choose the link on ${target.entityLabel} that points back to the ${forEach?.entityLabel ?? target.sourceLabel}: ${target.backLinks.map((b) => b.label).join(', ')}.`,
    );
  if (target.raisesItself && !choice.whenStates?.length)
    throw new Error(
      `A ${target.sourceLabel} raising a ${target.entityLabel} is limited to states a new one does not start in: ${target.states.map((s) => s.label).join(', ')}.`,
    );
  if (
    choice.whenStates?.some((s) => !target.states.some((x) => x.id === s)) ||
    new Set(choice.whenStates).size !== (choice.whenStates?.length ?? 0)
  )
    throw new Error(
      target.states.length
        ? `Choose states of ${target.sourceLabel} for when the button can be used: ${target.states.map((s) => s.label).join(', ')}.`
        : `${target.sourceLabel} has no lifecycle: the button can always be used.`,
    );
  const header = copiesProblem(
    target.header,
    choice.copy,
    target.entityLabel,
    choice.answers,
  );
  if (header) throw new Error(header);
  if (choice.moreLines?.length && !choice.copyLines)
    throw new Error('Choose the first list in copyLines, and more beside it.');
  for (const list of [
    ...(choice.copyLines ? [choice.copyLines] : []),
    ...(choice.moreLines ?? []),
  ]) {
    const lines = target.lineTables.find(
      (l) => l.from === list.from && l.to === list.to,
    );
    if (!lines)
      throw new Error(
        target.lineTables.length
          ? `Choose listed line tables to copy: ${target.lineTables.map((l) => `${l.fromLabel} into ${l.toLabel}`).join(', ')}.`
          : `${target.sourceLabel} has no lines that can be copied into ${target.entityLabel}.`,
      );
    if (!list.copy.length)
      throw new Error(
        `Choose at least one value to copy into the ${lines.toLabel} lines, or choose No lines.`,
      );
    if (
      list.only &&
      (!list.only.options.length ||
        !lines.choices?.some(
          (one) =>
            one.id === list.only!.field &&
            list.only!.options.every((o) =>
              one.answers.some((a) => a.id === o),
            ),
        ))
    )
      throw new Error(
        lines.choices?.length
          ? `Choose which ${lines.fromLabel} lines go into ${lines.toLabel} by the answers of one choice of theirs: ${lines.choices.map((one) => `${one.label} (${one.answers.map((a) => a.label).join(', ')})`).join('; ')}.`
          : `${lines.fromLabel} has no choice that says which lines go into ${lines.toLabel}; copy every line.`,
      );
    const only = list.onlyShort;
    if (only) {
      const into = lines.short?.find((i) => i.id === only.into);
      if (!into)
        throw new Error(
          lines.short
            ? `Choose where the difference goes on each ${lines.toLabel}: ${lines.short.map((i) => i.label).join(', ')}.`
            : `${lines.fromLabel} has no two numbers to compare; copy every line.`,
        );
      const number = (x: string) => into.numbers.some((n) => n.id === x);
      const figure = into.totals?.some((n) => n.id === only.have);
      if (
        !number(only.needed) ||
        (!number(only.have) && !figure) ||
        only.needed === only.have
      )
        throw new Error(
          `Choose two different numbers of each ${lines.fromLabel} line, what it needs and what it has, from: ${into.numbers.map((n) => n.label).join(', ')}.${into.totals ? ` What it has may also be worked out: ${into.totals.map((n) => n.label).join(', ')}.` : ''}`,
        );
    }
    // The difference is a copy of what a line needs into its field, so the
    // listed-copy, no-field-twice and required rules apply to it as well.
    const problem = copiesProblem(
      lines.copies,
      [...list.copy, ...(only ? [{ from: only.needed, to: only.into }] : [])],
      lines.toLabel,
      list.answers,
    );
    if (problem) throw new Error(problem);
  }
  return documentGenerationMember(target, choice);
}

/** The sentence the form and the review show for a drafted button. */
export function documentGenerationSentence(
  target: DocumentGenerationTarget,
  member: DeclareDocumentGeneration,
): string {
  const t = member.target;
  if (t.kind !== 'create') return '';
  const copied = (
    copies: readonly GenerationCopy[],
    chosen: readonly { from: string; to: string }[],
  ) =>
    chosen.map((p) => {
      const copy = copies.find((c) => c.to === p.to);
      const from = copy?.from.find((f) => f.id === p.from)?.label ?? p.from;
      return `${from} into ${copy?.toLabel ?? p.to}`;
    });
  const listWords = (list: NonNullable<typeof t.lines>): string[] => {
    const lines = target.lineTables.find(
      (l) => l.from === list.from && l.to === list.to,
    );
    if (!lines) return [];
    const { short, only } = list;
    const named = (id: string) =>
      [
        ...(lines.short ?? []),
        ...(lines.short ?? []).flatMap((i) => [
          ...i.numbers,
          ...(i.totals ?? []),
        ]),
      ].find((n) => n.id === id)?.label ?? id;
    const by = lines.choices?.find((one) => one.id === only?.field);
    const which = by
      ? ` that is ${only!.options.map((o) => by.answers.find((a) => a.id === o)?.label ?? o).join(' or ')} in ${by.label}`
      : '';
    return [
      short
        ? `each ${lines.fromLabel} line${which}${which ? ' and' : ''} whose ${named(short.needed)} is more than its ${named(short.have)} as a ${lines.toLabel} line with the difference in ${named(short.into)}`
        : `each ${lines.fromLabel} line${which} as a ${lines.toLabel} line`,
    ];
  };
  const parts = [
    ...copied(target.header, [
      ...t.header,
      ...(t.moments ?? []),
      ...(t.addresses ?? []),
      ...(t.answers ?? []),
    ]),
    ...[...(t.lines ? [t.lines] : []), ...(t.moreLines ?? [])].flatMap(
      listWords,
    ),
  ];
  const back = t.backLink
    ? target.backLinks.find((b) => b.id === t.backLink)?.label
    : undefined;
  if (t.perLinked && target.forEach) {
    const { entityLabel, linkLabel, states: stages } = target.forEach;
    const chosen = t.perLinked.states.map(
      (s) => stages.find((x) => x.id === s)?.label ?? s,
    );
    return `“${member.label}” on a ${target.sourceLabel} creates a ${target.entityLabel} for each ${entityLabel} that names it through ${linkLabel}, is ${chosen.join(' or ')} and has none yet, linked back to that ${entityLabel}${parts.length ? `, copying ${parts.join(', ')}` : ''}. The person reads them by name and confirms; all are made or none, at most ${String(DOCGEN_PER_LINKED_CAP)} in one press${states(member, target)}.`;
  }
  if (target.builtIn)
    return `“${member.label}” on a ${target.sourceLabel} creates a draft ${target.entityLabel}${back ? ` that links back through ${back}` : ''}${parts.length ? `, copying ${parts.join(', ')}` : ''}; once per record, and the ${target.entityLabel} then goes through its own review and approval${states(member, target)}.`;
  const field = target.marks?.find((one) => one.field === t.mark?.field);
  const option = (one: string | undefined) =>
    field?.options.find((o) => o.id === one)?.label ?? '';
  const writes = field
    ? `. It writes “${option(t.mark!.option)}” into ${field.label}${t.mark!.first ? `, and “${target.beside!}” writes “${option(t.mark!.first)}” there from now on` : ''}, so the two kinds stand in one list and are told apart`
    : '';
  return `“${member.label}” on a ${target.sourceLabel} creates a ${target.entityLabel} that links back${target.backLinks.length > 1 ? ` through ${target.backLinks.find((b) => b.id === t.backLink)?.label ?? 'its link'}` : ''}${parts.length ? `, copying ${parts.join(', ')}` : ''}${t.repeat === 'eachPress' ? '; every press creates another' : '; once per record'}${states(member, target)}${writes}.`;
}

function states(
  member: DeclareDocumentGeneration,
  target: DocumentGenerationTarget,
): string {
  const names = member.gate?.states.map(
    (s) => target.states.find((x) => x.id === s)?.label ?? s,
  );
  return names ? `; only while ${names.join(' or ')}` : '';
}

// A confirmed bill button uses the source line's declared currency, never a
// price or currency provided by the browser. A taxed invoice is offered too
// (SALES-TAX-T3A): the button names no tax code, the form "Sales tax" does.
export interface LineBillingTarget {
  readonly source: string;
  readonly document: string;
  readonly customer: string;
  readonly lines: string;
  readonly amount: string;
  readonly currency: { fieldId: string } | { code: string };
  /** PRICED-SUPPLY-1: the quantity and price a document line is priced from. */
  readonly copy?: readonly { readonly from: string; readonly to: string }[];
  /** INVOICE-WORDS-1: what each line can say, and what is suggested. */
  readonly words?: LineWordsOffer;
  /** Its discount fields: the owner chooses what fills each, or nothing. */
  readonly discounts?: readonly DiscountChoice[];
  /** BILL-LINES-STAGE-1: the stages of the record; absent without any. */
  readonly stages?: readonly BillStage[];
  /** PAIRS-FIX-1: the accounts a line of this bill may choose, when it
   * chooses one; absent, the bill has one account for every line. */
  readonly roles?: readonly GenerationChoice[];
  readonly description: string;
  /** TOGETHER-1: `customer` is a link of each line: one draft for each. */
  readonly eachCustomer?: true;
  /** BILL-TAKEN-1: `amount` is the price of one unit, billed for what the
   * lines took from stock; `describe` is the bill line's text field. */
  /** EVERY-LINKED-1: billed in shares, up to a percent typed at each press. */
  readonly share?: {
    readonly deposit?: string;
    readonly describe: string;
  };
  readonly taken?: {
    readonly describe?: string;
    /** The line's other amounts: one of them is its total, compared with. */
    readonly totals: readonly TakenLineTotal[];
  };
}

/** `total`: the line's own total a taken bill is compared with; `states`: the
 * stages the record is billed in. Named, because both are optional. */
export function lineBillingMember(
  t: LineBillingTarget,
  label: string,
  {
    total,
    states,
    words,
    roleId,
  }: {
    readonly total?: string | undefined;
    readonly states?: readonly string[] | undefined;
    /** INVOICE-WORDS-1: never for a line of what was taken. */
    readonly words?: LineWords | undefined;
    /** PAIRS-FIX-1: the account its lines are posted to, when they choose. */
    readonly roleId?: string | undefined;
  } = {},
) {
  return DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: t.source,
    ...(states && { gate: { states } }),
    target: {
      kind: 'bill',
      document: t.document,
      counterparty: t.customer,
      currency: t.currency,
      lines: t.taken
        ? {
            kind: 'taken',
            relation: t.lines,
            price: t.amount,
            ...(total !== undefined && { total }),
            ...(t.taken.describe !== undefined && {
              describe: t.taken.describe,
            }),
            ...(roleId !== undefined && { role: { roleId } }),
          }
        : {
            kind: 'relation',
            relation: t.lines,
            amount: t.amount,
            ...(t.eachCustomer && { eachCustomer: true }),
            ...(t.copy && { copy: t.copy }),
            ...(words && !t.share && { words }),
            ...(t.share && { share: t.share }),
            ...(roleId !== undefined && { role: { roleId } }),
          },
      earned: { kind: t.taken ? 'taken' : 'pressDay' },
    },
  });
}

export function lineBillingTargets(source: unknown): LineBillingTarget[] {
  return billingTargets(source, false).filter((t) => !t.share);
}

/** EVERY-LINKED-1: the same lines, billed up to a percent typed each time. */
export function shareBillingTargets(source: unknown): LineBillingTarget[] {
  return billingTargets(source, false).filter((t) => !!t.share);
}

/** Every line a button may bill, as the form and the assistant list them. */
export const billingOffers = (targets: {
  readonly lineBilling?: readonly LineBillingTarget[] | undefined;
  readonly shareBilling?: readonly LineBillingTarget[] | undefined;
}): readonly LineBillingTarget[] => [
  ...(targets.lineBilling ?? []),
  ...(targets.shareBilling ?? []),
];

/**
 * BILL-TAKEN-1: the same choices for lines that take from stock: what was
 * taken, times a listed amount of the line as the price of one unit.
 */
export function takenBillingTargets(source: unknown): LineBillingTarget[] {
  return billingTargets(source, true);
}

function billingTargets(source: unknown, taken: boolean): LineBillingTarget[] {
  const entities = rows(source, 'entities').filter(active);
  const tables = entities.filter((e) => rows(e.reportSource, 'amounts').length);
  if (!tables.length) return [];
  const def = catalogDefinition(source);
  if (def.languageVersion !== 'v6') return [];
  const bound = bindOpenItems(def);
  if (bound.status !== 'bound') return [];
  const links = rows(source, 'relations').filter(active);
  const fields = rows(source, 'fields').filter(active);
  const linkLabel = relationLabels(source);
  const taking = new Map<string, string>(
    taken
      ? lineStockBindings(source).map(
          ({ binding }) => [binding.host.lines, binding.host.quantity] as const,
        )
      : [],
  );
  if (taken && !taking.size) return [];
  const result: LineBillingTarget[] = [];
  for (const operation of bound.binding.operations.values()) {
    if (!isOpenItemIssue(operation)) continue;
    const invoice = operation.item;
    if (
      invoice.direction !== 'receivable' ||
      invoice.side !== 'debit' ||
      !invoice.lines ||
      invoice.scale < 2
    )
      continue;
    const doc = entities.find((e) => e.entityId === invoice.entityId);
    const party = targetOf(
      links.find((r) => r.relationId === invoice.counterpartyRelationId)
        ?.targetEntity,
    );
    if (!doc || !party || !isTenantId(invoice.entityId)) continue;
    const { posting } = invoice;
    const roles = posting?.counterRole.lineRoleFieldId
      ? posting.counterRole.allowedRoleIds.map((id) => ({
          id,
          label: postingRoleLabel(id),
        }))
      : undefined;
    // The bill line's first text field, in page order, says what was taken.
    const describe = fields
      .filter(
        (f) =>
          targetOf(f.entity) === invoice.lines!.entityId &&
          !taxLineFieldIds(operation.tax).includes(String(f.fieldId)) &&
          f.fieldId !== posting?.counterRole.lineAccountFieldId &&
          (f.fieldType as Row | undefined)?.kind === 'textFieldType',
      )
      .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))[0]?.fieldId;
    // EVERY-LINKED-1: the first one long enough to say which share is billed.
    const says = fields
      .filter(
        (f) =>
          targetOf(f.entity) === invoice.lines!.entityId &&
          !taxLineFieldIds(operation.tax).includes(String(f.fieldId)) &&
          f.fieldId !== posting?.counterRole.lineAccountFieldId &&
          (f.fieldType as Row | undefined)?.kind === 'textFieldType' &&
          Number((f.fieldType as Row).maximumLength) >= SHARE_TEXT_LENGTH,
      )
      .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))[0]?.fieldId as
      string | undefined;
    for (const table of tables) {
      const parent = links.find(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          targetOf(r.sourceEntity) === table.entityId,
      );
      if (!parent || (taken && !taking.has(String(parent.relationId))))
        continue;
      const header = entities.find(
        (e) => e.entityId === targetOf(parent.targetEntity),
      );
      if (
        !header ||
        header.companyOwnership !== 'entityOwned' ||
        !isTenantId(String(header.entityId)) ||
        header === doc
      )
        continue;
      // TOGETHER-1: or a customer of each line, one draft for each of them.
      const customers = links.filter(
        (r) =>
          r.ownership === 'reference' &&
          (targetOf(r.sourceEntity) === header.entityId ||
            (!taken && targetOf(r.sourceEntity) === table.entityId)) &&
          targetOf(r.targetEntity) === party,
      );
      const eachLine = (r: Row) => targetOf(r.sourceEntity) === table.entityId;
      for (const entry of rows(table.reportSource, 'amounts')) {
        const amount = fields.find(
          (f) =>
            f.fieldId === entry.fieldId &&
            targetOf(f.entity) === table.entityId,
        );
        const currency = entry.currency as Row | undefined;
        if (!amount || currency?.kind !== 'stored') continue;
        const code = fields.find(
          (f) =>
            f.fieldId === currency.fieldId &&
            targetOf(f.entity) === header.entityId,
        );
        if (
          !code ||
          isDiscount(
            def,
            String(table.entityId),
            String(amount.fieldId),
            invoice.lines.entityId,
          )
        )
          continue;
        // An amount worked out from the quantity is no price of one unit.
        if (
          taken &&
          workedOutFrom(
            def,
            String(amount.fieldId),
            taking.get(String(parent.relationId))!,
          )
        )
          continue;
        const totals = taken
          ? takenLineTotals(
              source,
              String(table.entityId),
              String(amount.fieldId),
            )
          : [];
        // BILL-TAKEN-1: what was taken never goes onto a document that prices it.
        const copy = taken
          ? []
          : pricedBillCopies(
              def,
              String(table.entityId),
              invoice.lines.entityId,
            );
        const discounts = discountChoices(
          def,
          String(table.entityId),
          String(amount.fieldId),
          invoice.lines.entityId,
          copy,
        );
        const nameOf = (id: string) =>
          String(fields.find((f) => f.fieldId === id)?.label);
        const asked = discounts
          .map((d) => ` · ${discountQuestion(d)}`)
          .join('');
        const others = taken
          ? takenAmountWords(def, String(amount.fieldId), totals, nameOf)
          : billedAmountWords(
              String(amount.label),
              otherAmounts(def, String(amount.fieldId)).map(nameOf),
            );
        const before = taken
          ? ''
          : beforeDiscountWords(def, String(amount.fieldId), discounts);
        const copied = copy.length
          ? ` · copying ${copy.map((m) => String(fields.find((f) => f.fieldId === m.from)?.label)).join(', ')}`
          : '';
        // A line of what was taken is described by its slip, nothing else.
        const words = taken
          ? undefined
          : lineWordsOffer(
              def,
              { entityId: String(table.entityId), titled: false },
              {
                lineEntityId: invoice.lines.entityId,
                taken: [
                  invoice.lines.amountFieldId,
                  ...taxLineFieldIds(operation.tax),
                  ...copy.map((m) => m.to),
                  ...discounts.map((d) => d.into),
                ],
                makes: invoice.entityId,
              },
            );
        const stages = billStagesOf(def, String(header.entityId));
        for (const customer of customers) {
          const choice: LineBillingTarget = {
            source: String(header.entityId),
            document: invoice.entityId,
            customer: String(customer.relationId),
            ...(eachLine(customer) && { eachCustomer: true as const }),
            lines: String(parent.relationId),
            amount: String(amount.fieldId),
            currency: { fieldId: String(code.fieldId) },
            ...(copy.length && { copy }),
            ...(discounts.length && { discounts }),
            ...(words && { words }),
            ...(stages.length && { stages }),
            ...(roles && { roles }),
            description: `${String(header.label)} → ${String(doc.label)} · ${String(table.label)} / ${taken ? `what was taken × ${String(amount.label)}` : String(amount.label)}${before && ` (${before})`} · ${linkLabel(String(customer.relationId))}${eachLine(customer) ? ' of each line, one draft for each customer' : ''} · ${String(code.label)}${copied}${asked}${others && ` · ${others}`}${operation.tax ? ' · without a tax code, which is asked for when the invoice is issued' : ''}`,
            ...(taken && {
              taken: {
                ...(typeof describe === 'string' && { describe }),
                totals,
              },
            }),
          };
          if (
            generationChoiceProblem(
              def,
              lineBillingMember(choice, 'Bill lines', {
                words: words?.suggested,
                roleId: roles?.[0]?.id,
              }),
            ) === null
          )
            result.push(choice);
          if (!taken && !copy.length && !discounts.length && says)
            for (const deposit of [
              undefined,
              ...rows(table.reportSource, 'amounts').flatMap((one) =>
                one.fieldId !== entry.fieldId &&
                JSON.stringify(one.currency) === JSON.stringify(entry.currency)
                  ? [String(one.fieldId)]
                  : [],
              ),
            ]) {
              const share = {
                ...(deposit !== undefined && { deposit }),
                describe: says,
              };
              const plain = { ...choice };
              delete (plain as { words?: unknown }).words;
              const offered: LineBillingTarget = {
                ...plain,
                share,
                description: `${choice.description} · in shares, up to a percent typed each time${deposit === undefined ? '' : `, with ${nameOf(deposit)} as a deposit to take off in step`}`,
              };
              if (
                generationChoiceProblem(
                  def,
                  lineBillingMember(offered, 'Bill lines', {
                    roleId: roles?.[0]?.id,
                  }),
                ) === null
              )
                result.push(offered);
            }
        }
      }
    }
  }
  // Neither the choice nor the resulting approval can depend on list order.
  // Withhold indistinguishable mappings instead of guessing which one to bill.
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  const key = (value: string) =>
    value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
  for (const item of result) {
    const display = key(item.description);
    if (seen.has(display)) ambiguous.add(display);
    seen.add(display);
  }
  return result.filter((item) => !ambiguous.has(key(item.description)));
}

// Submit a stable reference to the entire mapping, not its position in a
// possibly changed list. A stale or fabricated choice never drafts.
export const lineBillingKey = (t: LineBillingTarget) =>
  JSON.stringify([
    t.source,
    t.document,
    t.customer,
    t.lines,
    t.amount,
    t.currency,
    // Only a taken choice adds to the key: every other key keeps its text.
    ...(t.taken
      ? ['taken', t.taken.describe ?? '', t.taken.totals.map((x) => x.id)]
      : []),
    ...(t.share ? ['share', t.share.deposit ?? '', t.share.describe] : []),
    ...(t.copy ? [t.copy] : []),
    ...(t.discounts?.length
      ? [t.discounts.map((d) => [d.into, d.preselected ?? null])]
      : []),
  ]);

/** What a listed mapping says of one discount field, before it is answered. */
function discountQuestion(d: DiscountChoice): string {
  const names = d.from.map((f) => f.label);
  if (d.preselected !== undefined)
    return `${d.intoLabel} is filled from ${names[0]!}, unless you choose none`;
  return names.length
    ? `you choose what fills ${d.intoLabel}: ${names.join(', ')} or none`
    : `${d.intoLabel} stays blank: no value of the lines fits it`;
}

/** The owner's answers: the document's discount field to a source field, or null for none. */
export type DiscountAnswers = Readonly<Record<string, string | null>>;

/** Discount fields of a mapping somebody has still to answer. */
export const openDiscounts = (
  target: LineBillingTarget,
  answers: DiscountAnswers = {},
): readonly DiscountChoice[] =>
  (target.discounts ?? []).filter(
    (d) =>
      d.from.length > 0 &&
      d.preselected === undefined &&
      answers[d.into] === undefined,
  );

/** The line totals of a mapping somebody has still to choose from. */
export const openTotals = (target: LineBillingTarget) =>
  (target.taken?.totals.length ?? 0) > 1 ? target.taken!.totals : [];

/**
 * The amount of the line a bill of what was taken is compared with: the only
 * other one, or the one that was chosen. Never left out in silence.
 */
function chosenTotal(target: LineBillingTarget, answer: string | undefined) {
  const totals = target.taken?.totals ?? [];
  if (answer === undefined && totals.length < 2) return totals[0];
  const chosen = totals.find((t) => t.id === answer);
  if (!chosen)
    throw new Error(
      totals.length
        ? `Choose which amount of the line is its total: ${totals.map((t) => t.label).join(', ')}. The press compares it with what is billed.`
        : 'This billing rule has no line total to choose.',
    );
  return chosen;
}

export function draftLineBilling(
  targets: readonly LineBillingTarget[],
  key: string,
  label: string,
  answers: DiscountAnswers = {},
  /** Which listed amount is the line's total, when there are several. */
  totalFieldId?: string,
  whenStates?: readonly string[],
  words?: LineWords | null,
  /** PAIRS-FIX-1: the account of its lines, on a bill whose lines choose. */
  roleId?: string,
) {
  const target = targets.find((t) => lineBillingKey(t) === key);
  if (!target)
    throw new Error('Choose a listed source, customer and invoice mapping.');
  const states = chosenStages(target.stages, whenStates);
  const discounts = target.discounts ?? [];
  if (Object.keys(answers).some((id) => !discounts.some((d) => d.into === id)))
    throw new Error('Choose a discount for a listed field of this invoice.');
  const [open] = openDiscounts(target, answers);
  if (open)
    throw new Error(
      `Choose what fills ${open.intoLabel}: ${open.from.map((f) => f.label).join(', ')}, or none.`,
    );
  const total = chosenTotal(target, totalFieldId);
  const chosen = discounts.map((d) => {
    const id =
      answers[d.into] === undefined
        ? (d.preselected ?? null)
        : answers[d.into]!;
    const from = d.from.find((f) => f.id === id);
    if (id !== null && !from)
      throw new Error(
        `Choose a listed value for ${d.intoLabel}: ${d.from.map((f) => f.label).join(', ') || 'only none'}.`,
      );
    return { ...d, from };
  });
  const copy = [
    ...(target.copy ?? []),
    ...chosen.flatMap(({ from, into }) =>
      from ? [{ from: from.id, to: into }] : [],
    ),
  ];
  const said = chosenWords(target.words, words);
  const role = target.roles?.find((r) => r.id === roleId);
  if (target.roles && !role)
    throw new Error(
      `The lines of this bill choose their account. Choose the one these lines are posted to: ${target.roles.map((r) => r.label).join(', ')}.`,
    );
  if (!target.roles && roleId !== undefined)
    throw new Error(
      'This bill has one account for every line; leave the account out.',
    );
  return {
    member: lineBillingMember(
      { ...target, ...(copy.length && { copy }) },
      label,
      { total: total?.id, states, words: said, roleId: role?.id },
    ),
    description: target.description,
    /** What each line will say, said beside the preview. */
    words: target.taken?.describe
      ? 'Each line says how much was taken and on which slip.'
      : target.share
        ? 'Each line says which share of which amount it bills.'
        : lineWordsSentence(target.words, said),
    /** What a bill of what was taken is compared with, beside the preview. */
    total: total
      ? `The page and the press say when a line’s ${total.label} is not its quantity times its price per unit. The price per unit is what is billed.${fixedTotalWords([total])}`
      : null,
    /** PAIRS-FIX-1: the chosen account, said beside the preview. */
    account: role ? `Each line is posted to ${role.label}.` : null,
    /** In which stages it is billed, said beside the preview. */
    stages: billStagesSentence(target.stages, states),
    /** The pairs that were chosen, said beside the preview. */
    discounts: chosen.map(({ from, intoLabel }) =>
      from
        ? `${intoLabel} is filled from ${from.label}.`
        : `${intoLabel} stays blank: a discount on the line is not carried over.`,
    ),
  };
}

/**
 * AI-BUILDER-PARITY-1: what the AI drafter accepts for a button, the union of
 * the two Customize forms' choices: a create-from button (DocumentGenerationDraft)
 * or the billing button (a listed line billing key, `lineBillingKey`, and the
 * button name). The drafter reads this only as its tool description;
 * draftDocumentGenerationFromInput hands the choice to the very builder the
 * screen calls, by the screen's own rule (a billing key named means billing).
 */
const BillDiscounts = z
  .array(z.strictObject({ into: id, from: id.nullable() }))
  .max(3);

const ButtonWords = z.strictObject({
  button: id,
  billed: id,
  /** Absent takes the listed suggestion, null writes none. */
  words: LineWordsSchema.nullable().optional(),
});
const ReadyToBill = z.strictObject({
  /** A listed live button. */
  button: id,
  /** Its listed stages that mean the work is done; none takes the page off. */
  states: z.array(id).max(12),
});
const BillDay = z.strictObject({
  /** A listed live button. */
  button: id,
  /** press: the day on which the bill is made; null: somebody types it. */
  day: z.literal('press').nullable(),
});
const BillDayDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().min(1).max(60),
  billDay: BillDay,
});
const ReadyDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().min(1).max(60),
  readyToBill: ReadyToBill,
});
const ButtonConditionDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().min(1).max(60),
  buttonWhen: ButtonWhen,
});
/** STAGE-BILLS-1: what the lines of a listed live button are. */
const LineRulesDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().min(1).max(60),
  lineRules: BillRulesDraft,
});
const ButtonWordsDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().min(1).max(60),
  buttonWords: ButtonWords,
});

export const DocumentGenerationDrafterInput = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  raiseFrom: id.optional(),
  creates: id.optional(),
  backLink: z.string().max(200).optional(),
  whenStates: z.array(id).min(1).max(12).optional(),
  copy: pairs.optional(),
  copyLines: copiedList.omit({ onlyShort: true }).optional(),
  // OUTSIDE-1-A5: what the answers of copied choices become; more lists.
  answers: answersOf.optional(),
  moreLines: z
    .array(copiedList.omit({ onlyShort: true }))
    .max(DOCGEN_MORE_LISTS)
    .optional(),
  // OUTSIDE-1-A5: partners for the answers of a listed live button.
  buttonAnswers: ButtonAnswers.optional(),
  // OUTSIDE-1-A6: which files a listed live button takes along.
  buttonFiles: ButtonFiles.optional(),
  repeat: z.enum(['once', 'eachPress']).optional(),
  forEachLinked: ForEachLinked.optional(),
  /** STAGE-BILLS-1: what the lines of a listed live button are. */
  lineRules: BillRulesDraft.optional(),
  billMapping: z.string().min(1).max(2000).optional(),
  billDiscounts: BillDiscounts.optional(),
  // INVOICE-WORDS-1: absent takes the listed suggestion, null writes none.
  billWords: LineWordsSchema.nullable().optional(),
  // INVOICE-WORDS-1: the words of a listed button that is already live.
  buttonWords: ButtonWords.optional(),
  // SMALL-GAPS-275: which stages of a live button's record are ready to bill.
  readyToBill: ReadyToBill.optional(),
  // PICK-1: who types the day of the bills of a listed live button.
  billDay: BillDay.optional(),
  // FACTS-OF-DATES-1: what must hold of the record for a live button.
  buttonWhen: ButtonWhen.optional(),
  // BILL-TAKEN-1: which listed amount is the line's total.
  billTotal: id.optional(),
  // PAIRS-FIX-1: which listed account its lines are posted to.
  billRole: id.optional(),
  // RECORD-FOLLOWS-2: the listed choice the new record is told apart by.
  writesChoice: GenerationMark.optional(),
  // RATED-SOURCES-1: the Customize screen's collect form (collect-draft.ts).
  collect: CollectDraft.optional(),
  // HOURS-TO-BILL-1: the Customize screen's clocked-time form.
  time: TimeBillingDraft.optional(),
  // START-UNDO-1: a listed press whose records the button takes back.
  undo: PressUndoDraft.optional(),
  // LINES-MOVE-1: listed lines that a person may move to another record.
  moveLines: LineMoveDraft.optional(),
});
const ButtonAnswersDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  buttonAnswers: ButtonAnswers,
});
const ButtonFilesDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  buttonFiles: ButtonFiles,
});
const MoveLinesDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  moveLines: LineMoveDraft,
});

const UndoButtonDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  undo: PressUndoDraft,
});

const TimeButtonDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  whenStates: z.array(id).min(1).max(12).optional(),
  time: TimeBillingDraft,
});

const CollectButtonDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().trim().min(1).max(60),
  collect: CollectDraft,
});

// The label is passed as the screen passes it to draftLineBilling (untrimmed).
const BillingDraft = z.strictObject({
  kind: z.literal('declareDocumentGeneration'),
  label: z.string().min(1).max(60),
  billMapping: z.string().min(1).max(2000),
  billDiscounts: BillDiscounts.optional(),
  billWords: LineWordsSchema.nullable().optional(),
  billTotal: id.optional(),
  billRole: id.optional(),
  whenStates: z.array(id).min(1).max(12).optional(),
});

export function draftDocumentGenerationFromInput(
  targets: {
    readonly documentGenerations?: readonly DocumentGenerationTarget[];
    readonly lineBilling?: readonly LineBillingTarget[];
    readonly shareBilling?: readonly LineBillingTarget[];
    readonly collect?: readonly CollectTarget[];
    readonly timeBilling?: readonly TimeBillingTarget[];
    readonly wordedButtons?: readonly WordedButton[];
    readonly readyButtons?: readonly ReadyButton[];
    readonly billDays?: readonly BillDayButton[];
    readonly conditionButtons?: readonly ConditionButton[];
    readonly answerButtons?: readonly AnswerButton[];
    readonly fileButtons?: readonly FileButton[];
    readonly billRules?: readonly BillRuleButton[];
    readonly pressUndos?: readonly PressUndoTarget[];
    readonly lineMoves?: readonly LineMoveTarget[];
  },
  input: unknown,
): DeclareDocumentGeneration {
  if (
    input &&
    typeof input === 'object' &&
    (input as { moveLines?: unknown }).moveLines !== undefined
  ) {
    const parsed = MoveLinesDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'A button that moves lines has only kind, label and moveLines (listed lines, the stages, and listed fields or links that stay alike or are copied).',
      );
    return draftLineMove(
      targets.lineMoves ?? [],
      parsed.data.label,
      parsed.data.moveLines,
    );
  }
  if (
    input &&
    typeof input === 'object' &&
    (input as { undo?: unknown }).undo !== undefined
  ) {
    const parsed = UndoButtonDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'A button that undoes a press has only kind, label and undo (a listed press and, for an action, a listed way back).',
      );
    return draftPressUndo(
      targets.pressUndos ?? [],
      parsed.data.label,
      parsed.data.undo,
    );
  }
  // INVOICE-WORDS-1: a words choice names only kind, label and buttonWords.
  if (
    input &&
    typeof input === 'object' &&
    (input as { buttonWords?: unknown }).buttonWords !== undefined
  ) {
    const parsed = ButtonWordsDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'Words of a live button have only kind, label (the button’s own) and buttonWords (a listed button and billed, copied exactly, and the words).',
      );
    const { words, ...key } = parsed.data.buttonWords;
    return draftButtonWords(targets.wordedButtons ?? [], key, words).member;
  }
  // SMALL-GAPS-275: and so does what is ready to bill.
  if (
    input &&
    typeof input === 'object' &&
    (input as { readyToBill?: unknown }).readyToBill !== undefined
  ) {
    const parsed = ReadyDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'Ready to bill has only kind, label (the button’s own) and readyToBill (a listed button and its listed stages).',
      );
    return draftReadyStages(
      targets.readyButtons ?? [],
      parsed.data.readyToBill,
    );
  }
  // PICK-1: and who types the day of its bills.
  if (
    input &&
    typeof input === 'object' &&
    (input as { billDay?: unknown }).billDay !== undefined
  ) {
    const parsed = BillDayDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'The day of a bill has only kind, label (the button’s own) and billDay (a listed button, and day: press or null).',
      );
    return draftBillDay(targets.billDays ?? [], parsed.data.billDay);
  }
  // FACTS-OF-DATES-1: and what must hold for a button to be there.
  if (
    input &&
    typeof input === 'object' &&
    (input as { buttonWhen?: unknown }).buttonWhen !== undefined
  ) {
    const parsed = ButtonConditionDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'When a button is there has only kind, label (the button’s own) and buttonWhen (a listed button and up to three of its listed facts).',
      );
    return draftButtonCondition(
      targets.conditionButtons ?? [],
      parsed.data.buttonWhen,
    );
  }
  // OUTSIDE-1-A5: and what the answers it copies become.
  if (
    input &&
    typeof input === 'object' &&
    (input as { buttonAnswers?: unknown }).buttonAnswers !== undefined
  ) {
    const parsed = ButtonAnswersDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'What answers become has only kind, label (the button’s own) and buttonAnswers (a listed button and choice, and a partner for each answer).',
      );
    return draftButtonAnswers(
      targets.answerButtons ?? [],
      parsed.data.buttonAnswers,
    );
  }
  // OUTSIDE-1-A6: and which files it takes along.
  if (
    input &&
    typeof input === 'object' &&
    (input as { buttonFiles?: unknown }).buttonFiles !== undefined
  ) {
    const parsed = ButtonFilesDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'Files that go along have only kind, label (the button’s own) and buttonFiles (a listed button, listed places, and whether a press stops or goes on).',
      );
    return draftButtonFiles(targets.fileButtons ?? [], parsed.data.buttonFiles);
  }
  // STAGE-BILLS-1: and what its lines are.
  if (
    input &&
    typeof input === 'object' &&
    (input as { lineRules?: unknown }).lineRules !== undefined
  ) {
    const parsed = LineRulesDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'What the lines of a bill are has only kind, label (the button’s own) and lineRules (a listed button and its rules, of listed IDs).',
      );
    return draftBillRules(targets.billRules ?? [], parsed.data.lineRules);
  }
  // HOURS-TO-BILL-1: a clocked-time choice names only kind, label and time.
  if (
    input &&
    typeof input === 'object' &&
    (input as { time?: unknown }).time !== undefined
  ) {
    const parsed = TimeButtonDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'A button that bills clocked time has only kind, label, time (a listed mapping and rate, the rounding and the detail) and whenStates (listed stages it is billed in).',
      );
    return draftTimeBilling(
      targets.timeBilling ?? [],
      parsed.data.label,
      parsed.data.time,
      parsed.data.whenStates,
    );
  }
  // RATED-SOURCES-1: a collect choice names only kind, label and collect.
  if (
    input &&
    typeof input === 'object' &&
    (input as { collect?: unknown }).collect !== undefined
  ) {
    const parsed = CollectButtonDraft.safeParse(input);
    if (!parsed.success)
      throw new Error(
        'A collect button has only kind, label and collect (an invoice, its period and the record types it collects, all listed).',
      );
    return draftCollect(
      targets.collect ?? [],
      parsed.data.label,
      parsed.data.collect,
    );
  }
  if (
    !input ||
    typeof input !== 'object' ||
    (input as { billMapping?: unknown }).billMapping === undefined
  )
    return draftDocumentGeneration(targets.documentGenerations ?? [], input);
  const parsed = BillingDraft.safeParse(input);
  if (!parsed.success)
    throw new Error(
      'A billing button has only kind, label, billMapping (a listed billing key, copied exactly), billDiscounts (one answer for each listed discount field), billTotal (one of the listed line totals), billRole (one of the listed accounts), whenStates (listed stages it is billed in) and billWords (what each line says).',
    );
  return draftLineBilling(
    billingOffers(targets),
    parsed.data.billMapping,
    parsed.data.label,
    Object.fromEntries(
      (parsed.data.billDiscounts ?? []).map((d) => [d.into, d.from]),
    ),
    parsed.data.billTotal,
    parsed.data.whenStates,
    parsed.data.billWords,
    parsed.data.billRole,
  ).member;
}
