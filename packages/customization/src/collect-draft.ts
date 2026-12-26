import { noteUnreadOffer } from './unread-offers.js';
import { taxLineFieldIds } from '../../canonical-model/src/document-tax.js';
import {
  bindOpenItems,
  CanonicalIdSchema,
  CanonicalSignedDecimalStringSchema,
  collectPriceTermSchema,
  isOpenItemIssue,
  normalizeApplicationPackage,
  VersionedNormalizedApplicationPackageSchema,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import { z } from 'zod';

import {
  derivedOperandIds,
  termHeaderReads,
} from '../../canonical-model/src/line-totals.js';
import type { DerivedTerm } from '../../canonical-model/src/line-totals-schema.js';

import { generationChoiceProblem } from './apply/document-generation.js';
import { isTenantId } from './apply/shared.js';
import {
  DeclareDocumentGenerationSchema,
  LineWordsSchema,
  type DeclareDocumentGeneration,
} from './document-generation.js';
import {
  chosenWords,
  lineWordsOffer,
  type LineWordsOffer,
} from './line-words-draft.js';
import { postingRoleLabel } from './open-item-posting.js';
import { relationLabels } from './relation-labels.js';

/**
 * RATED-SOURCES-1: the catalog the Customize screen form and the AI drafter
 * share for the `collect` target of `declareDocumentGeneration` (a button on
 * a draft invoice that collects every open billable record of the chosen
 * record types for its customer and period, one line each). It lists, per
 * invoice type, the record types you built that could be billed, with their
 * customer links, states, dates, numbers (stored values and calculations
 * alike, so the quantity and price can be any calculated value), prices
 * through links, and the record types that can serve as a rate table (a
 * lookup a price formula reads: its value, where each band starts, and the
 * values a row is matched on). The draft takes only listed IDs, never an amount and never `ids`; the
 * shared binder (`documentGenerationProblem`) gives the final sentence.
 */

type Def = VersionedNormalizedApplicationPackage;

// The same reading as document-generation-draft's (kept here: that module
// imports this one for the drafter's input).
function catalogDefinition(source: unknown): Def {
  const parsed = VersionedNormalizedApplicationPackageSchema.safeParse(source);
  if (parsed.success) return parsed.data;
  return normalizeApplicationPackage(source) as Def;
}

export interface CollectChoice {
  readonly id: string;
  readonly label: string;
}

/** A value a rate row or a billed record can be matched on, with its kind. */
export interface CollectKey extends CollectChoice {
  /** text, number, or link:<target record type> (a match needs equal kinds). */
  readonly kind: string;
}

export interface CollectRecordType {
  readonly entity: string;
  readonly label: string;
  readonly customers: readonly CollectChoice[];
  /** Text fields that hold the record's currency code. */
  readonly currencies: readonly CollectChoice[];
  readonly states: readonly CollectChoice[];
  readonly dates: readonly CollectChoice[];
  /** Plain numbers (stored or calculated): a quantity, a measure, a price. */
  readonly numbers: readonly CollectChoice[];
  /** Amounts with a currency: a price only. */
  readonly amounts: readonly CollectChoice[];
  /** Instants: a start and an end measure the hours billed. */
  readonly instants: readonly CollectChoice[];
  /**
   * A price on a record this one links to; RATED-SOURCES-2: also a number a
   * price formula reads through the link at the press (`[link].[field]`).
   */
  readonly linkedPrices: readonly {
    readonly via: string;
    readonly fieldId: string;
    readonly label: string;
    /** The link's own label and the field's (the formula's `[link].[field]`). */
    readonly link: string;
    readonly fieldLabel: string;
  }[];
  readonly keys: readonly CollectKey[];
  /** Fields that can be copied onto the invoice line. */
  readonly copyFrom: readonly CollectChoice[];
  /** INVOICE-WORDS-1: what its line can say, and what is suggested. */
  readonly words?: LineWordsOffer;
}

export interface CollectRateTable {
  readonly entity: string;
  readonly label: string;
  /** Plain numbers: where a band starts, or its price. */
  readonly numbers: readonly CollectChoice[];
  /** Amounts: a band's price. */
  readonly amounts: readonly CollectChoice[];
  readonly keys: readonly CollectKey[];
}

export interface CollectTarget {
  readonly invoice: string;
  readonly invoiceLabel: string;
  /** Dates of the invoice: the period it collects. */
  readonly dates: readonly CollectChoice[];
  /** Posting roles a line may choose; absent: one account for every line. */
  readonly roles?: readonly CollectChoice[];
  /** The invoice is taxed: every record type names a tax code. */
  readonly taxed: boolean;
  /** Fields of the invoice line a record's field can be copied into. */
  readonly lineFields: readonly CollectChoice[];
  readonly records: readonly CollectRecordType[];
  readonly tables: readonly CollectRateTable[];
}

/** What the form offers, and so what the drafter may draft, per record type. */
export const COLLECT_MATCH_LIMIT = 2;
export const COLLECT_COPY_LIMIT = 2;
export const COLLECT_SOURCE_LIMIT = 8;
/** Lookups one price formula reads (the form and the drafter alike). */
export const COLLECT_LOOKUP_LIMIT = 2;

const NUMBER_KINDS = new Set(['exactDecimalFieldType', 'integerFieldType']);

export function collectTargets(source: unknown): CollectTarget[] {
  let def: Def;
  try {
    def = catalogDefinition(source);
  } catch {
    noteUnreadOffer();
    return [];
  }
  if (def.languageVersion !== 'v6') return [];
  const linkLabel = relationLabels(source);
  const bound = bindOpenItems(def);
  if (bound.status !== 'bound') return [];
  const active = (x: { readonly lifecycle?: string }) =>
    x.lifecycle !== 'retired';
  const v6 = def as Def & {
    rollups?: readonly { fieldId: string }[];
    derivedTotals?: readonly { fieldId: string }[];
  };
  const computedOnRead = new Set([
    ...(v6.rollups ?? []).map((d) => d.fieldId),
    ...(v6.derivedTotals ?? []).map((d) => d.fieldId),
  ]);
  const stateFields = new Set(
    def.stateMachines.map((m) => m.stateField.fieldId),
  );
  const fieldsOf = (entityId: string) =>
    def.fields.filter(
      (f) =>
        f.entity.targetId === entityId &&
        active(f) &&
        !computedOnRead.has(f.fieldId) &&
        !stateFields.has(f.fieldId),
    );
  const choice = (f: { fieldId: string; label: string }) => ({
    id: f.fieldId,
    label: f.label,
  });
  const isLine = (entityId: string) =>
    def.relations.some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        r.sourceEntity.targetId === entityId &&
        active(r),
    );
  const label = (entityId: string) =>
    def.entities.find((e) => e.entityId === entityId)?.label ?? entityId;
  const references = (entityId: string) =>
    def.relations.filter(
      (r) =>
        r.ownership === 'reference' &&
        r.sourceEntity.targetId === entityId &&
        active(r),
    );
  const hasCurrency = (f: Def['fields'][number]) =>
    (f.fieldType as { currency?: unknown }).currency !== undefined ||
    f.fieldType.kind === 'moneyFieldType';
  const numbers = (entityId: string) =>
    fieldsOf(entityId)
      .filter((f) => NUMBER_KINDS.has(f.fieldType.kind) && !hasCurrency(f))
      .map(choice);
  const amounts = (entityId: string) =>
    fieldsOf(entityId)
      .filter((f) => f.fieldType.kind === 'moneyFieldType')
      .map(choice);
  const keys = (entityId: string): CollectKey[] => [
    ...fieldsOf(entityId)
      .filter(
        (f) =>
          !hasCurrency(f) &&
          (f.fieldType.kind === 'textFieldType' ||
            NUMBER_KINDS.has(f.fieldType.kind)),
      )
      .map((f) => ({
        ...choice(f),
        kind: f.fieldType.kind === 'textFieldType' ? 'text' : 'number',
      })),
    ...references(entityId).map((r) => ({
      id: r.relationId,
      label: linkLabel(r.relationId),
      kind: `link:${r.targetEntity.targetId}`,
    })),
  ];
  const builtByYou = def.entities.filter(
    (e) =>
      active(e) &&
      isTenantId(e.entityId) &&
      /:entity\.custom_/u.test(e.entityId) &&
      !isLine(e.entityId),
  );
  const result: CollectTarget[] = [];
  for (const operation of bound.binding.operations.values()) {
    if (!isOpenItemIssue(operation)) continue;
    const item = operation.item;
    if (
      item.direction !== 'receivable' ||
      item.side !== 'debit' ||
      !item.lines ||
      item.scale < 2 ||
      !isTenantId(item.entityId)
    )
      continue;
    const party = def.relations.find(
      (r) => r.relationId === item.counterpartyRelationId,
    )?.targetEntity.targetId;
    const lineEntity = def.relations.find(
      (r) => r.relationId === item.lines!.relationId,
    )?.sourceEntity.targetId;
    if (!party || !lineEntity) continue;
    const wordsFor = (entityId: string) => {
      const words = lineWordsOffer(
        def,
        { entityId, titled: true },
        {
          lineEntityId: lineEntity,
          taken: [
            item.lines!.amountFieldId,
            item.posting?.counterRole.lineRoleFieldId,
            item.posting?.counterRole.lineAccountFieldId,
            ...taxLineFieldIds(operation.tax),
          ],
        },
      );
      return words ? { words } : {};
    };
    const records: CollectRecordType[] = builtByYou
      .filter(
        (e) =>
          e.entityId !== item.entityId &&
          (e as { companyOwnership?: string }).companyOwnership ===
            'entityOwned',
      )
      .flatMap((e) => {
        const customers = references(e.entityId).filter(
          (r) => r.targetEntity.targetId === party,
        );
        const machine = def.stateMachines.find(
          (m) => m.entity.targetId === e.entityId && active(m),
        );
        if (!customers.length || !machine) return [];
        const fields = fieldsOf(e.entityId);
        return [
          {
            entity: e.entityId,
            label: e.label,
            customers: customers.map((r) => ({
              id: r.relationId,
              label: linkLabel(r.relationId),
            })),
            currencies: fields
              .filter((f) => f.fieldType.kind === 'textFieldType')
              .map(choice),
            states: machine.states.map((s) => ({
              id: s.stateId,
              label: s.label ?? s.stateId,
            })),
            dates: fields
              .filter((f) => f.fieldType.kind === 'dateFieldType')
              .map(choice),
            numbers: numbers(e.entityId),
            amounts: amounts(e.entityId),
            instants: fields
              .filter(
                (f) =>
                  f.fieldType.kind === 'dateTimeFieldType' &&
                  f.fieldType.timezoneSemantics === 'utcInstant',
              )
              .map(choice),
            linkedPrices: references(e.entityId).flatMap((r) =>
              [
                ...numbers(r.targetEntity.targetId),
                ...amounts(r.targetEntity.targetId),
              ].map((p) => ({
                via: r.relationId,
                fieldId: p.id,
                label: `${p.label} of its ${linkLabel(r.relationId)}`,
                link: linkLabel(r.relationId),
                fieldLabel: p.label,
              })),
            ),
            keys: keys(e.entityId),
            copyFrom: fields.filter((f) => !hasCurrency(f)).map(choice),
            ...wordsFor(e.entityId),
          },
        ];
      });
    if (!records.length) continue;
    const tables: CollectRateTable[] = builtByYou
      .filter((e) => e.entityId !== item.entityId)
      .flatMap((e) => {
        const n = numbers(e.entityId);
        if (!n.length) return [];
        return [
          {
            entity: e.entityId,
            label: e.label,
            numbers: n,
            amounts: amounts(e.entityId),
            keys: keys(e.entityId),
          },
        ];
      });
    const roleFieldId = item.posting?.counterRole.lineRoleFieldId;
    result.push({
      invoice: item.entityId,
      invoiceLabel: label(item.entityId),
      dates: fieldsOf(item.entityId)
        .filter((f) => f.fieldType.kind === 'dateFieldType')
        .map(choice),
      ...(roleFieldId !== undefined && {
        roles: (item.posting?.counterRole.allowedRoleIds ?? []).map((id) => ({
          id,
          label: postingRoleLabel(id),
        })),
      }),
      taxed: operation.tax !== undefined,
      lineFields: fieldsOf(lineEntity)
        .filter(
          (f) =>
            f.fieldId !== item.lines!.amountFieldId &&
            f.fieldId !== roleFieldId &&
            !hasCurrency(f),
        )
        .map(choice),
      records,
      tables,
    });
  }
  return result;
}

const id = z.string().min(1).max(200);

/**
 * The drafted collect button: the member's own shape with the invoice named
 * `invoice` (the drafter's flat tool schema keeps `source` for other kinds).
 */
export const CollectDraftSource = z.strictObject({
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
    // RATED-SOURCES-1: a calculation (the formula language's number terms)
    // over listed numbers of the record and the values of listed lookups.
    z.strictObject({
      expression: collectPriceTermSchema(
        CanonicalIdSchema,
        CanonicalSignedDecimalStringSchema,
      ),
      lookups: z
        .array(
          z
            .strictObject({
              table: id,
              value: id,
              from: id.optional(),
              on: id.optional(),
              match: z
                .array(z.strictObject({ table: id, record: id }))
                .min(1)
                .max(COLLECT_MATCH_LIMIT)
                .optional(),
            })
            .refine(
              (l) => l.on === undefined || l.from !== undefined,
              'A lookup chooses a band by a value only when it names where each band starts.',
            ),
        )
        .min(1)
        .max(COLLECT_LOOKUP_LIMIT)
        .optional(),
    }),
  ]),
  roleId: id.optional(),
  taxCode: z
    .union([
      z.strictObject({ code: z.string().min(1).max(64) }),
      z.strictObject({ fieldId: id }),
    ])
    .optional(),
  copy: z
    .array(z.strictObject({ from: id, to: id }))
    .min(1)
    .max(COLLECT_COPY_LIMIT)
    .optional(),
  /** Absent takes the listed suggestion, null writes no words. */
  words: LineWordsSchema.nullable().optional(),
});

export const CollectDraft = z.strictObject({
  invoice: id,
  period: z.strictObject({ from: id, to: id }),
  sources: z.array(CollectDraftSource).min(1).max(COLLECT_SOURCE_LIMIT),
});
export type CollectChoiceInput = z.infer<typeof CollectDraft>;

const listed = (choices: readonly { id: string }[], value: string) =>
  choices.some((c) => c.id === value);

/**
 * The `declareDocumentGeneration` collect member for a listed choice.
 * Anything not listed is refused here with a sentence, before apply; the
 * binder's own sentence follows when the definition is given.
 */
export function draftCollect(
  targets: readonly CollectTarget[],
  label: string,
  input: unknown,
  definition?: unknown,
): DeclareDocumentGeneration {
  const choice = CollectDraft.parse(input);
  const target = targets.find((t) => t.invoice === choice.invoice);
  if (!target)
    throw new Error(
      'Choose a listed invoice type: a receivable with lines that you built.',
    );
  const { from, to } = choice.period;
  if (!listed(target.dates, from) || !listed(target.dates, to) || from === to)
    throw new Error(
      `Choose two listed dates of ${target.invoiceLabel} for the period it collects.`,
    );
  for (const src of choice.sources) {
    const record = target.records.find((r) => r.entity === src.entity);
    if (!record)
      throw new Error(
        `Choose listed record types to collect onto ${target.invoiceLabel}: ${target.records.map((r) => r.label).join(', ')}.`,
      );
    const name = record.label;
    if (!listed(record.customers, src.counterparty))
      throw new Error(`Choose a listed customer link of ${name}.`);
    if (
      'fieldId' in src.currency &&
      !listed(record.currencies, src.currency.fieldId)
    )
      throw new Error(`Choose a listed currency field of ${name}.`);
    if (src.states.some((s) => !listed(record.states, s)))
      throw new Error(
        `Choose listed states of ${name}: ${record.states.map((s) => s.label).join(', ')}.`,
      );
    if (!listed(record.dates, src.earned))
      throw new Error(
        `Choose a listed date of ${name} for the day it is earned.`,
      );
    if (
      'fieldId' in src.quantity
        ? !listed(record.numbers, src.quantity.fieldId)
        : !listed(record.instants, src.quantity.start) ||
          !listed(record.instants, src.quantity.end)
    )
      throw new Error(
        `Choose a listed number of ${name} (or a start and end time) for the quantity.`,
      );
    const price = src.price;
    if ('expression' in price) {
      const lookups = price.lookups ?? [];
      const values = new Set<string>();
      for (const lookup of lookups) {
        const table = target.tables.find((t) => t.entity === lookup.table);
        if (!table) throw new Error(`Choose a listed rate table for ${name}.`);
        if (
          (lookup.from !== undefined && !listed(table.numbers, lookup.from)) ||
          !listed([...table.numbers, ...table.amounts], lookup.value) ||
          (lookup.on !== undefined && !listed(record.numbers, lookup.on)) ||
          (lookup.match ?? []).some(
            (m) =>
              !listed(table.keys, m.table) || !listed(record.keys, m.record),
          )
        )
          throw new Error(
            `Choose listed values of ${table.label} (where a band starts, its price, what it is matched on) and of ${name}.`,
          );
        values.add(lookup.value);
      }
      // RATED-SOURCES-2: a number read through a listed link.
      const hops = termHeaderReads(price.expression as DerivedTerm);
      for (const hop of hops)
        if (
          !record.linkedPrices.some(
            (p) => p.via === hop.relationId && p.fieldId === hop.fieldId,
          )
        )
          throw new Error(
            `The price formula of ${name} reads only listed numbers of the records ${name} links to.`,
          );
      const linked = new Set(hops.map((hop) => hop.fieldId));
      for (const operand of derivedOperandIds(price.expression as DerivedTerm))
        if (
          !values.has(operand) &&
          !linked.has(operand) &&
          !listed([...record.numbers, ...record.amounts], operand)
        )
          throw new Error(
            `The price formula of ${name} reads only listed numbers of ${name} and the values it looks up.`,
          );
    } else if ('via' in price) {
      if (
        !record.linkedPrices.some(
          (p) => p.via === price.via && p.fieldId === price.fieldId,
        )
      )
        throw new Error(`Choose a listed price through a link of ${name}.`);
    } else if (!listed([...record.numbers, ...record.amounts], price.fieldId))
      throw new Error(`Choose a listed price of ${name}.`);
    if (src.roleId !== undefined && !listed(target.roles ?? [], src.roleId))
      throw new Error(
        target.roles
          ? `Choose a posting role ${target.invoiceLabel} allows: ${target.roles.map((r) => r.label).join(', ')}.`
          : `${target.invoiceLabel} has one account for every line; leave the posting role out.`,
      );
    for (const pair of src.copy ?? [])
      if (
        !listed(record.copyFrom, pair.from) ||
        !listed(target.lineFields, pair.to)
      )
        throw new Error(
          `Choose listed fields of ${name} and of the invoice line to copy.`,
        );
  }
  const member = DeclareDocumentGenerationSchema.parse({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: choice.invoice,
    target: {
      kind: 'collect',
      period: choice.period,
      sources: choice.sources.map(({ words, ...src }) => {
        const offer = target.records.find(
          (r) => r.entity === src.entity,
        )?.words;
        // A field the owner copies into already says what they chose.
        const filled = (src.copy ?? []).some(
          (pair) => pair.to === offer?.suggested.into,
        );
        const said =
          words === undefined && filled ? undefined : chosenWords(offer, words);
        return { ...src, ...(said && { words: said }) };
      }),
    },
  });
  if (definition !== undefined) {
    const problem = generationChoiceProblem(
      catalogDefinition(definition),
      member,
    );
    if (problem) throw new Error(problem.message);
  }
  return member;
}
