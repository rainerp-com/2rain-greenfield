import { mustBeGiven } from './older-may-lack.js';
import { recordConditionRefusal } from './record-condition.js';
import { WORKED_TEXT_MINIMUM, type WorkedLine } from './worked-line.js';
import { taxedBy, taxReasonFieldIds } from './document-tax-schema.js';
import type {
  ReportCurrencyBinding,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';
import { SHARE_TEXT_LENGTH } from './bill-share.js';
import type { BillRules } from './bill-rules.js';
import { bindOrderedCosts, orderedCostProblem } from './ordered-cost.js';
import { createHash } from 'node:crypto';

import { mayGiveTimeBack } from './billing.js';

import { givesTimeBack } from './document-generation-schema.js';
import { takeBackProblem, type TakeBackDeclaration } from './press-undo.js';
import { lineMoveProblem, type LineMoveDeclaration } from './line-move.js';
import { createdLists } from './document-generation-schema.js';
import { createdFilesProblem } from './created-files.js';
import { answersProblem, listsProblem, sharesList } from './created-lists.js';
import {
  shortfallCountsProblem,
  shortfallTotalChecker,
} from './shortfall-total.js';
import type {
  DocumentGenerationCreateLines,
  DocumentGenerationCreateMapping,
  DocumentGenerationBillableSource,
  DocumentGenerationCalculatedPrice,
  DocumentGenerationLookup,
  DocumentGenerationBillTarget,
  DocumentGenerationCollectTarget,
  DocumentGenerationCreateTarget,
  DocumentGenerationCreditTarget,
  DocumentGenerationDeclaration,
  DocumentGenerationLineWords,
  DocumentGenerationMapping,
  DocumentGenerationTakenLines,
  DocumentGenerationUnusedTimeTarget,
  DocumentGenerationTimeLines,
} from './document-generation-schema.js';
import { canonicalize } from './canonicalize.js';
import { sameCalendar } from './copied-moment.js';
import {
  isTaxKind,
  TAX_CODE_PATTERN,
  taxLineFieldIds,
} from './document-tax.js';
import { lineStockBindings } from './line-stock.js';
import { CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS } from './layout.js';
import {
  bindOpenItems,
  isOpenItemIssue,
  type OpenItemOperationBinding,
  type OpenItemTypeBinding,
} from './open-item.js';
import {
  PRICED_LINES_NOT_SUPPLIED,
  pricedLineEntities,
} from './line-pricing.js';
import { derivedOperandIds, termHeaderReads } from './line-totals.js';
import {
  fieldsBehind,
  pricedBillProblem,
  pricedOperandIds,
} from './priced-supply.js';
import type { LineStockBinding } from './line-stock.js';
import { billedLineTypes, chargedTwiceProblem } from './billing-family.js';
import { lineParent } from './block-host.js';
import { quantityEntries } from './quantity-entry.js';
import { withoutTrailing } from './linear-text.js';
import type { DerivedTerm } from './line-totals-schema.js';
import {
  TIME_LINE_TEXT_MINIMUM,
  timeDeclarationDigest,
} from './time-billing.js';
import { isTimeEntriesRead, jobTimeEntities } from './time-clock.js';

/**
 * X5-DOCGEN slice 1, Raise (docs/design-notes/X5-DOCGEN.md §2.1, §3 "Record
 * target"). A declared generation reads one source record of a tenant type
 * and creates one record of another tenant type through that type's own
 * create operation: mapped header values, a link back to the source, and up
 * to 100 mapped lines through the same line-insert path a template create
 * uses (N1). No money moves; the target's own create derives, validates and
 * totals as for a person's create.
 *
 * The binder refuses by name, in a plain sentence, everything the runtime
 * could not keep safe: types that are not live, tenant-built, company-owned
 * header types; a back link that is not an optional-or-required link on the
 * target to the source; a mapped pair of different kinds, a narrower text, a
 * coarser decimal, a quantity of another unit, an amount of another currency
 * (or a stored-currency amount without its currency field copied beside it),
 * a choice, a date-time or an address; a target field the
 * server writes (a calculated value, a total, a state, a document number, the
 * back link itself); a required target field or link left unmapped; a line
 * table that is not the source's or the target's; and gate states that are
 * not the source's. Customize apply and the compiler call the same function,
 * so an applied generation always compiles (D11).
 */
export const DOCGEN_CAPABILITY = 'northstar.docgen:capability.generate';
/** Surface manifest reader 101 reads `documentGenerations` (X5-DOCGEN). */
export const DOCGEN_SURFACE_READER = 101;
/** The line cap of the create path Raise shares with template creates. */
export const DOCGEN_LINE_CAP = 100;
/** NUMBERS-MANY-1: a document that takes goods back names every line they went
 * with, and one press puts up to 200 of those into stock. */
export const DOCGEN_BACK_LINE_CAP = 200;

/**
 * Surface manifest reader rung of a release declaring a `bill` generation
 * (X5-DOCGEN slice 2): a runtime that reads only `create` would refuse to
 * parse it, so it is refused below this rung.
 */
export const DOCGEN_BILL_SURFACE_READER = 107;
/**
 * Surface manifest reader rung of a release declaring a per-line Raise
 * (X5-DOCGEN-3a, `perLine`): a runtime that cannot parse it refuses it.
 */
export const DOCGEN_PER_LINE_SURFACE_READER = 109;
/**
 * Surface manifest reader rung of a release declaring a Raise into a
 * built-in record type (X5-DOCGEN-3b: no back link, stamped fields).
 */
export const DOCGEN_BUILT_IN_SURFACE_READER = 110;
/**
 * Surface manifest reader rung of a release declaring a Raise that copies
 * only the lines short of what they need (DOCUMENT-FROM-SOURCE-1,
 * `lines.shortfall`): a runtime that would copy every line refuses it.
 */
export const DOCGEN_SHORTFALL_SURFACE_READER = 115;
/**
 * Surface manifest reader rung of a release declaring a Raise whose press
 * checks each copied line's unit against its item's own unit
 * (BUILTIN-LINKS-2, `lines.unit`): a runtime that would copy the bare
 * number refuses it.
 */
export const DOCGEN_LINE_UNIT_SURFACE_READER = 116;
/**
 * SUPPLIER-CREDIT-1: surface manifest reader rung of a release declaring a
 * Raise whose new lines link back to the lines they came from, or that stamps
 * the press's moment into a field of a record type you built.
 */
export const DOCGEN_LINE_LINK_SURFACE_READER = 157;

/**
 * MAKE-STOCK-1: surface manifest reader rung of a release declaring a Raise
 * that makes one line from the record itself; a runtime that would raise the
 * record without its line refuses it. Provisional, renumbered at merge.
 */
export const DOCGEN_OWN_LINE_SURFACE_READER = 202;

/**
 * OUTSIDE-1-A5: surface manifest reader rung of a release whose button copies
 * several lists, chosen lines, choices, addresses, or a date with a time beside
 * lines; a lower runtime refuses the unknown keys. Provisional.
 */
export const DOCGEN_LISTS_SURFACE_READER = 319;

export function declaresGenerationLineLink(
  generations: readonly DocumentGenerationDeclaration[],
): boolean {
  return generations.some(
    ({ target }) =>
      target.kind === 'create' &&
      (createdLists(target).some(
        ({ backLinkRelationId }) => backLinkRelationId !== undefined,
      ) ||
        (target.stampFieldIds !== undefined &&
          /:entity\.custom_/u.test(target.entityId))),
  );
}

/** Most records one per-line press raises (design note §Cap, am. 5). */
export const DOCGEN_PER_LINE_CAP = 25;
/** Most header cells one supplied row may be fenced on (0159 header_fence). */
export const DOCGEN_HEADER_FENCE_CAP = 12;

/**
 * BILLABLE-SOURCES-1: surface manifest reader rung of a release declaring a
 * `collect` generation; a runtime that cannot parse it refuses it.
 */
export const DOCGEN_COLLECT_SURFACE_READER = 117;
/**
 * RATED-SOURCES-1: surface manifest reader rung of a release whose collect
 * generation prices a source by a calculation (`price.kind` calculated,
 * with owner-table lookups).
 */
export const DOCGEN_RATED_SURFACE_READER = 118;
/**
 * BILL-TAKEN-1: surface manifest reader rung of a release declaring a bill
 * of what its lines took from stock (`lines.kind` taken); a runtime that
 * cannot parse it refuses it. Provisional number.
 */
export const DOCGEN_TAKEN_SURFACE_READER = 183;
/**
 * HOURS-TO-BILL-1: surface manifest reader rung of a release declaring a bill
 * of clocked time (`lines.kind` time); a runtime that cannot parse it refuses
 * it.
 */
export const DOCGEN_TIME_SURFACE_READER = 150;
/**
 * INVOICE-WORDS-1: surface manifest reader rung of a release whose billing
 * button says what each line is for (`words`); a runtime that cannot parse it
 * refuses it, so no line is drafted without the words its owner chose.
 */
export const DOCGEN_WORDS_SURFACE_READER = 184;
/** TOGETHER-1: a lower runtime looks for the customer on the record alone. */
export const DOCGEN_LINE_CUSTOMER_SURFACE_READER = 320;
/** SMALL-GAPS-275: a button that names the stages that are ready to bill; an
 * older reader refuses the unknown key. Provisional: renumbered at merge. */
export const DOCGEN_READY_SURFACE_READER = 242;
/**
 * STAGE-BILLS-1: a bill button with rules of its own. A runtime below this rung
 * would bill the work beside its agreed total.
 */
export const DOCGEN_RULES_SURFACE_READER = 259;
/** LAST-RULES-1: a rule that reads what suppliers billed; a lower runtime
 * refuses the unknown key. Provisional: renumbered at merge. */
export const DOCGEN_BOUGHT_SURFACE_READER = 284;
/** TIME-PRICE-1: a line of a bill that is worked out from its other lines; a
 * lower runtime would leave it out. Provisional: renumbered at merge. */
export const DOCGEN_WORKED_SURFACE_READER = 423;
/** PICK-1: a button whose new drafts have the day of the press. An older
 * runtime would refuse the key unnamed. */
export const DOCGEN_DATED_SURFACE_READER = 430;
/** EVERY-LINKED-1: a lower runtime would bill a line whole that is billed in
 * shares. */
export const DOCGEN_SHARE_SURFACE_READER = 198;
/**
 * RETURN-CREDIT-1: surface manifest reader rung of a release declaring a
 * `credit` generation; a runtime that cannot parse it refuses it.
 */
export const DOCGEN_CREDIT_SURFACE_READER = 182;
/**
 * MANY-MAKERS-1: surface manifest reader rung of a release whose button makes
 * one record for each linked record (`perLinked`); a runtime that cannot
 * parse it refuses it. Provisional number.
 */
export const DOCGEN_PER_LINKED_SURFACE_READER = 199;
/** Most records one such press makes; more refuses, so all or none is true. */
export const DOCGEN_PER_LINKED_CAP = 50;
/** Most linked records without one that a press looks through. */
export const DOCGEN_PER_LINKED_READ_CAP = 500;
/** Most credit notes one press drafts: one per invoice concerned. */
export const DOCGEN_CREDIT_CAP = 25;
/** Most records one collect press bills (each is one invoice line). */
export const DOCGEN_COLLECT_CAP = 200;

export {
  createdLists,
  DOCGEN_MORE_LISTS,
  documentGenerationSchemas,
  type DocumentGenerationCreateLines,
  type DocumentGenerationCreateMapping,
  type DocumentGenerationBillableSource,
  type DocumentGenerationCalculatedPrice,
  type DocumentGenerationLookup,
  COLLECT_LOOKUP_CAP,
  type DocumentGenerationBillTarget,
  type DocumentGenerationCollectTarget,
  type DocumentGenerationCreateTarget,
  type DocumentGenerationCreditTarget,
  type DocumentGenerationDeclaration,
  type DocumentGenerationFiles,
  type DocumentGenerationLineWords,
  type DocumentGenerationMapping,
  type DocumentGenerationTakeBackTarget,
  type DocumentGenerationMoveLinesTarget,
  type DocumentGenerationTakenLines,
  type DocumentGenerationRelationLines,
  type DocumentGenerationTimeLines,
  type DocumentGenerationUnusedTimeTarget,
  givesTimeBack,
} from './document-generation-schema.js';

type Def = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = Def['fields'][number];
type Relation = Def['relations'][number];

/** The generations a v6 definition declares (none for older languages). */
export function documentGenerationsOf(
  def: VersionedNormalizedApplicationPackage,
): readonly DocumentGenerationDeclaration[] {
  return def.languageVersion === 'v6'
    ? ((
        def as {
          documentGenerations?: readonly DocumentGenerationDeclaration[];
        }
      ).documentGenerations ?? [])
    : [];
}

export interface DocumentGenerationHolder {
  readonly entityId: string;
  readonly label: string;
}

/** The field IDs the server writes on create: never a mapping target. */
function serverWritten(def: Def): Set<string> {
  const v6 = def as Def & {
    derivedDecimals?: readonly { fieldId: string }[];
    rollups?: readonly { fieldId: string }[];
    derivedTotals?: readonly { fieldId: string }[];
  };
  return new Set([
    ...(v6.derivedDecimals ?? []).map((d) => d.fieldId),
    ...(v6.rollups ?? []).map((d) => d.fieldId),
    ...(v6.derivedTotals ?? []).map((d) => d.fieldId),
    ...def.stateMachines.map((m) => m.stateField.fieldId),
    ...def.fields
      .filter((f) => (f as { numbering?: unknown }).numbering !== undefined)
      .map((f) => f.fieldId),
  ]);
}

/** The field IDs a source cannot be read from (computed on read). */
function readOnlyComputed(def: Def): Set<string> {
  const v6 = def as Def & {
    rollups?: readonly { fieldId: string }[];
    derivedTotals?: readonly { fieldId: string }[];
  };
  return new Set([
    ...(v6.rollups ?? []).map((d) => d.fieldId),
    ...(v6.derivedTotals ?? []).map((d) => d.fieldId),
  ]);
}

const isActive = (x: { readonly lifecycle?: string }) =>
  x.lifecycle !== 'retired';

/** RECORD-FOLLOWS-2: a date with a time, into a date or another of them. */
const momentPair = (from: Field, to: Field): boolean =>
  from.fieldType.kind === 'dateTimeFieldType' &&
  (to.fieldType.kind === 'dateFieldType' ||
    to.fieldType.kind === 'dateTimeFieldType');
/** A button that copies nothing but the record itself may write a choice: what
 * it makes is then built in one place. */
const plainCreate = (target: DocumentGenerationCreateTarget): boolean =>
  /:entity\.custom_/u.test(target.entityId) &&
  !target.lines &&
  !target.ownLine &&
  !target.perLine &&
  !target.perLinked;

/**
 * OUTSIDE-1-A5: what a button that makes a record of an owner's type copies
 * beside the plain values: choices with their partners, addresses, and dates
 * with their time. `offered`: a choice without partners yet, for a form.
 */
interface Wide {
  readonly offered?: boolean;
}

/** Why one field cannot be copied into another, or null. */
function copyProblem(
  from: Field,
  to: Field,
  wide?: Wide,
  options?: DocumentGenerationCreateMapping['options'],
): string | null {
  const a = from.fieldType,
    b = to.fieldType;
  const pair = `${from.label} cannot be copied into ${to.label}`;
  if (a.kind !== b.kind) return `${pair}: they hold different kinds of value.`;
  switch (a.kind) {
    case 'enumFieldType':
      if (wide)
        return wide.offered && !options
          ? null
          : answersProblem(from, to, options);
      return `${pair}: choices are not copied between record types yet.`;
    case 'dateTimeFieldType':
      return `${pair}: date-times are not copied between record types yet.`;
    case 'addressFieldType':
      if (wide) return null;
      return `${pair}: addresses are not copied between record types yet.`;
    case 'textFieldType':
      return b.kind === 'textFieldType' && b.maximumLength < a.maximumLength
        ? `${pair}: ${to.label} holds shorter text.`
        : null;
    case 'exactDecimalFieldType':
    case 'quantityFieldType':
      if ('scale' in b && b.scale < a.scale)
        return `${pair}: ${to.label} keeps fewer decimals.`;
      // Fix round 1 (P3): a quantity is copied as its number, so only into
      // the same unit (1.5 h never becomes 1.5 min).
      return a.kind === 'quantityFieldType' &&
        b.kind === 'quantityFieldType' &&
        a.baseUnit.targetId !== b.baseUnit.targetId
        ? `${pair}: they are counted in different units.`
        : null;
    case 'moneyFieldType':
      return b.kind === 'moneyFieldType' &&
        (b.scale < a.scale || b.currencyCode !== a.currencyCode)
        ? `${pair}: ${to.label} keeps fewer decimals or another currency.`
        : null;
    default:
      return null;
  }
}

/** A tenant amount's declared currency (its record type's `reportSource`). */
export function amountCurrency(
  def: Def,
  field: Field,
): ReportCurrencyBinding | undefined {
  const entity = def.entities.find((e) => e.entityId === field.entity.targetId);
  return (
    entity as
      | {
          reportSource?: {
            amounts?: readonly {
              fieldId: string;
              currency: ReportCurrencyBinding;
            }[];
          };
        }
      | undefined
  )?.reportSource?.amounts?.find((a) => a.fieldId === field.fieldId)?.currency;
}

/**
 * Fix round 1 (P6): a Customize money field is an exact decimal whose
 * currency is declared beside it (fixed, or a stored currency field). An
 * amount is copied only into an amount, in the same fixed currency, or, when
 * both read a stored currency, with the source's currency field copied into
 * the target's in the same button (`copied`: target ID to source ID).
 */
function amountProblem(
  def: Def,
  from: Field,
  to: Field,
  copied: ReadonlyMap<string, string>,
): string | null {
  const a = amountCurrency(def, from),
    b = amountCurrency(def, to);
  const pair = `${from.label} cannot be copied into ${to.label}`;
  if (!a && !b) return null;
  if (!a || !b) {
    const [amount, plain] = a ? [from, to] : [to, from];
    return `${pair}: ${amount.label} is an amount in a currency and ${plain.label} is not.`;
  }
  if (a.kind === 'fixed' && b.kind === 'fixed')
    return a.currencyCode === b.currencyCode
      ? null
      : `${pair}: they are amounts in different currencies.`;
  if (a.kind !== 'stored' || b.kind !== 'stored')
    return `${pair}: they keep their currency differently.`;
  if (copied.get(b.fieldId) === a.fieldId) return null;
  const label = (id: string) =>
    def.fields.find((f) => f.fieldId === id)?.label ?? id;
  return `Copy ${label(a.fieldId)} into ${label(b.fieldId)} as well: ${to.label} is an amount in that currency.`;
}

/**
 * Checks one mapping list between two holders (header to header, or line to
 * line). `skip` names target fields and links filled by the generation itself
 * (the back link, the line number, the parent link).
 */
function mappingProblem(
  def: Def,
  map: readonly DocumentGenerationCreateMapping[],
  fromHolders: DocumentGenerationHolder | readonly DocumentGenerationHolder[],
  to: DocumentGenerationHolder,
  skip: ReadonlySet<string>,
  copied: ReadonlyMap<string, string>,
  builtInTarget = false,
  wide?: Wide,
): string | null {
  const seen = new Set<string>();
  for (const pair of map) {
    if (seen.has(pair.to))
      return `${to.label} has two values copied into one field.`;
    seen.add(pair.to);
    const problem = pairProblem(
      def,
      pair,
      fromHolders,
      to,
      skip,
      copied,
      builtInTarget,
      wide,
    );
    if (problem) return problem;
  }
  return unfilledProblem(def, to, seen, skip);
}

/**
 * CUSTOMIZE-FORMS-2: why one copy cannot be made on its own (no other copy
 * assumed), or null; the Customize catalog lists only pairs this accepts.
 */
export function documentGenerationCopyProblem(
  def: VersionedNormalizedApplicationPackage,
  pair: DocumentGenerationMapping,
  from: DocumentGenerationHolder,
  to: DocumentGenerationHolder,
  skip: ReadonlySet<string>,
  // DOCUMENT-FROM-SOURCE-1: an admitted built-in target (its own create
  // refuses an over-long text by name), as the binder treats it.
  builtInTarget = false,
  /** OUTSIDE-1-A5: an owner's type takes choices, addresses and moments. */
  wide = false,
): string | null {
  if (def.languageVersion !== 'v6') return 'Choose a v6 release.';
  const currency = documentGenerationCurrencyCopy(def, pair, from, to);
  return pairProblem(
    def as Def,
    pair,
    from,
    to,
    skip,
    new Map(currency ? [[currency.to, currency.from]] : []),
    builtInTarget,
    wide ? { offered: true } : undefined,
  );
}

/**
 * CUSTOMIZE-FORMS-2: an amount whose currency is a stored field on both
 * sides is copied only with that currency (`amountProblem`); this is the
 * copy it then needs, or undefined.
 */
export function documentGenerationCurrencyCopy(
  def: VersionedNormalizedApplicationPackage,
  pair: DocumentGenerationMapping,
  from: DocumentGenerationHolder,
  to: DocumentGenerationHolder,
): DocumentGenerationMapping | undefined {
  if (def.languageVersion !== 'v6') return undefined;
  const v6 = def as Def;
  const field = (entityId: string, id: string) =>
    v6.fields.find((f) => f.fieldId === id && f.entity.targetId === entityId);
  const a = field(from.entityId, pair.from),
    b = field(to.entityId, pair.to);
  const ca = a && amountCurrency(v6, a),
    cb = b && amountCurrency(v6, b);
  return ca?.kind === 'stored' && cb?.kind === 'stored'
    ? { from: ca.fieldId, to: cb.fieldId }
    : undefined;
}

/** The required fields and links of a target no copy fills, or null. */
export function documentGenerationUnfilled(
  def: VersionedNormalizedApplicationPackage,
  to: DocumentGenerationHolder,
  skip: ReadonlySet<string>,
): { readonly fields: readonly string[]; readonly links: readonly string[] } {
  if (def.languageVersion !== 'v6') return { fields: [], links: [] };
  const v6 = def as Def;
  const written = serverWritten(v6);
  return {
    fields: v6.fields
      .filter(
        (f) =>
          f.entity.targetId === to.entityId &&
          isActive(f) &&
          mustBeGiven(f) &&
          !skip.has(f.fieldId) &&
          !written.has(f.fieldId),
      )
      .map((f) => f.fieldId),
    links: v6.relations
      .filter(
        (r) =>
          r.sourceEntity.targetId === to.entityId &&
          isActive(r) &&
          mustBeGiven(r) &&
          !skip.has(r.relationId),
      )
      .map((r) => r.relationId),
  };
}

function pairProblem(
  def: Def,
  pair: DocumentGenerationCreateMapping,
  fromHolders: DocumentGenerationHolder | readonly DocumentGenerationHolder[],
  to: DocumentGenerationHolder,
  skip: ReadonlySet<string>,
  copied: ReadonlyMap<string, string>,
  // X5-DOCGEN-3b: a built-in target's create refuses an over-long text by
  // name at the press (its own check), so a longer text may be copied in.
  builtInTarget = false,
  wide?: Wide,
): string | null {
  // X5-DOCGEN-3a: a per-line header map reads the source header or its line.
  const froms = Array.isArray(fromHolders)
    ? (fromHolders as readonly DocumentGenerationHolder[])
    : [fromHolders as DocumentGenerationHolder];
  const from = froms[0]!;
  const fromIds = new Set(froms.map((h) => h.entityId));
  const fieldOf = (entityId: string, id: string) =>
    def.fields.find(
      (f) =>
        f.fieldId === id &&
        (entityId === from.entityId
          ? fromIds.has(f.entity.targetId)
          : f.entity.targetId === entityId) &&
        isActive(f),
    );
  const linkOf = (entityId: string, id: string) =>
    def.relations.find(
      (r) =>
        r.relationId === id &&
        (entityId === from.entityId
          ? fromIds.has(r.sourceEntity.targetId)
          : r.sourceEntity.targetId === entityId) &&
        r.ownership === 'reference' &&
        isActive(r),
    );
  const written = serverWritten(def);
  const computed = readOnlyComputed(def);
  {
    if (skip.has(pair.to))
      return `${to.label}: that field is filled by the button itself.`;
    if (taxReasonFieldIds(def).has(pair.to))
      return `${to.label}: the reason for another tax code is typed by a person, never copied.`;
    const sourceField = fieldOf(from.entityId, pair.from);
    const sourceLink = linkOf(from.entityId, pair.from);
    if (!sourceField && !sourceLink)
      return `Choose a field or link of ${from.label} to copy from.`;
    if (sourceField && computed.has(sourceField.fieldId))
      return `${sourceField.label} is calculated when it is read; copy a stored field.`;
    const targetField = fieldOf(to.entityId, pair.to);
    const targetLink = linkOf(to.entityId, pair.to);
    if (!targetField && !targetLink)
      return `Choose a field or link of ${to.label} to copy into.`;
    if (targetField && written.has(targetField.fieldId))
      return `${targetField.label} is calculated or assigned on ${to.label}; it cannot be copied.`;
    if (pair.options && sourceField?.fieldType.kind !== 'enumFieldType')
      return `Only a choice of ${from.label} has answers that become others.`;
    if (sourceField && targetField) {
      const shorterText =
        builtInTarget &&
        sourceField.fieldType.kind === 'textFieldType' &&
        targetField.fieldType.kind === 'textFieldType';
      const moment = wide && momentPair(sourceField, targetField);
      if (
        moment &&
        targetField.fieldType.kind === 'dateTimeFieldType' &&
        !sameCalendar(def, [sourceField.fieldId, targetField.fieldId])
      )
        return `${sourceField.label} cannot be copied into ${targetField.label}: both must keep their time by the company's calendar.`;
      const problem =
        (shorterText || moment
          ? null
          : copyProblem(sourceField, targetField, wide, pair.options)) ??
        amountProblem(def, sourceField, targetField, copied);
      if (problem) return problem;
    } else if (sourceLink && targetLink) {
      if (sourceLink.targetEntity.targetId !== targetLink.targetEntity.targetId)
        return `A link of ${from.label} can be copied only into a link to the same record type.`;
    } else
      return `A field of ${from.label} can be copied only into a field, and a link only into a link.`;
  }
  return null;
}

function unfilledProblem(
  def: Def,
  to: DocumentGenerationHolder,
  seen: ReadonlySet<string>,
  skip: ReadonlySet<string>,
): string | null {
  const written = serverWritten(def);
  const unfilledField = def.fields.find(
    (f) =>
      f.entity.targetId === to.entityId &&
      isActive(f) &&
      mustBeGiven(f) &&
      !seen.has(f.fieldId) &&
      !skip.has(f.fieldId) &&
      !written.has(f.fieldId),
  );
  if (unfilledField)
    return `Copy a value into ${unfilledField.label}: it is required on ${to.label}.`;
  const unfilledLink = def.relations.find(
    (r) =>
      r.sourceEntity.targetId === to.entityId &&
      isActive(r) &&
      mustBeGiven(r) &&
      !seen.has(r.relationId) &&
      !skip.has(r.relationId),
  );
  if (unfilledLink) {
    const linked =
      def.entities.find(
        (e) => e.entityId === unfilledLink.targetEntity.targetId,
      )?.label ?? unfilledLink.targetEntity.targetId;
    return `Copy a ${linked} into ${to.label}: the link is required.`;
  }
  return null;
}

/** The line table of a header: its parent-scoped child relation by ID. */
function lineTable(
  def: Def,
  headerId: string,
  relationId: string,
): (DocumentGenerationHolder & { readonly relation: Relation }) | undefined {
  const relation = def.relations.find(
    (r) =>
      r.relationId === relationId &&
      r.ownership === 'parentScopedChild' &&
      r.targetEntity.targetId === headerId &&
      isActive(r),
  );
  const entity =
    relation &&
    def.entities.find((e) => e.entityId === relation.sourceEntity.targetId);
  return relation && entity
    ? { entityId: entity.entityId, label: entity.label, relation }
    : undefined;
}

/**
 * X5-DOCGEN-3b: the admission a module declares on a record type's own
 * create (`generationTarget`): the fields a button may fill, and the ones the
 * press stamps with its instant. Undefined: the type is not admitted.
 */
export function generationTargetOf(
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
):
  | {
      readonly fields: readonly string[];
      readonly lines?:
        | {
            readonly relation: string;
            readonly fields: readonly string[];
            readonly quantity?: LineQuantity | undefined;
          }
        | undefined;
      readonly stamp?: readonly string[] | undefined;
    }
  | undefined {
  if (def.languageVersion !== 'v6') return undefined;
  const op = (def as Def).operations.find(
    (o) =>
      o.operationId ===
        entityId.replace(':entity.', ':operation.') + '_create' &&
      isActive(o) &&
      o.effect.kind === 'createRecordEffect',
  );
  return op && 'generationTarget' in op ? op.generationTarget : undefined;
}

/** The line-number field Customize gives every line table, if present. */
export function docgenLineNumberFieldId(lineEntityId: string): string {
  return `${lineEntityId.replace(':entity.', ':field.')}_line_number`;
}

/**
 * The refusal, in a plain sentence, of one declared generation; null when it
 * binds.
 */
/**
 * BUILTIN-LINKS-2: a built-in header that may be the SOURCE of a Raise. By
 * shape: a first-party type Customize already extends, not a line, read in
 * exactly one company by its own get. The press reads it in its stored
 * company exactly as it reads an owner record (the docgen executor), so the
 * module's own definition is untouched. Today: the sales and purchase order.
 */
export function builtInGenerationSource(
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
): boolean {
  if (def.languageVersion !== 'v6') return false;
  if (/:entity\.custom_/u.test(entityId)) return false;
  const v6 = def as Def;
  const local = entityId.slice(
    entityId.indexOf(':entity.') + ':entity.'.length,
  );
  if (
    !entityId.includes(':entity.') ||
    !(CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS as readonly string[]).includes(
      local,
    )
  )
    return false;
  const entity = v6.entities.find((e) => e.entityId === entityId);
  if (!entity || !isActive(entity)) return false;
  if (
    v6.relations.some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        r.sourceEntity.targetId === entityId &&
        isActive(r),
    )
  )
    return false;
  const get = v6.queries.find(
    (q) =>
      q.queryId === entityId.replace(':entity.', ':query.') + '_get' &&
      isActive(q),
  ) as { legalEntityScope?: { cardinality?: string } } | undefined;
  return get?.legalEntityScope?.cardinality === 'exactlyOne';
}

/** A line table's quantity, its item and its unit (a module declaration). */
interface LineQuantity {
  readonly fieldId: string;
  readonly itemFieldId: string;
  readonly unit:
    { readonly fieldId: string } | { readonly itemBaseUnitFieldId: string };
}

/**
 * BUILTIN-LINKS-2 (review S1): what a first-party module declares, on its
 * own get, for its record type as the SOURCE of a Raise.
 */
export function generationSourceOf(
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
):
  | {
      readonly lines?:
        | { readonly relation: string; readonly quantity: LineQuantity }
        | undefined;
    }
  | undefined {
  if (def.languageVersion !== 'v6') return undefined;
  const get = (def as Def).queries.find(
    (q) =>
      q.queryId === entityId.replace(':entity.', ':query.') + '_get' &&
      isActive(q),
  );
  return get && 'generationSource' in get ? get.generationSource : undefined;
}

type LineUnit = NonNullable<
  NonNullable<
    Extract<
      DocumentGenerationDeclaration['target'],
      { kind: 'create' }
    >['lines']
  >['unit']
>;

/**
 * BUILTIN-LINKS-2 (review S1, owner ruling 1): a button never copies a line
 * quantity without its unit. When a built-in source's lines are read, its
 * module must declare how they are counted; a copied quantity carries its
 * item and its unit into the target line's unit field, or, when the target
 * line counts in the item's own unit, the press checks each line's unit
 * against its item (`lines.unit`, derived here, never chosen by hand). A
 * quantity copied anywhere else travels with its unit. Returns the unit
 * check the declaration must carry, or a refusal in a plain sentence. Keyed
 * on declarations, never on record type names.
 */
export function docgenLineUnit(
  def: VersionedNormalizedApplicationPackage,
  decl: DocumentGenerationDeclaration,
  /** OUTSIDE-1-A5: one of its lists; its first one if not said. */
  list?: DocumentGenerationCreateLines,
): { readonly unit?: LineUnit } | string {
  if (def.languageVersion !== 'v6' || decl.target.kind !== 'create') return {};
  const v6 = def as Def;
  const create = list ? { ...decl.target, lines: list } : decl.target;
  const labelOf = (id: string) =>
    v6.fields.find((f) => f.fieldId === id)?.label ?? id;
  const entityLabel = (id: string) =>
    v6.entities.find((e) => e.entityId === id)?.label ?? id;
  const lineEntity = (relationId: string) =>
    v6.relations.find((r) => r.relationId === relationId)?.sourceEntity
      .targetId ?? relationId;
  const read = create.lines?.fromRelationId ?? create.perLine?.relationId;
  const copies = create.lines ? lineCopies(create.lines) : create.header;
  const declared = generationSourceOf(def, decl.sourceEntityId)?.lines;
  let source: LineQuantity | undefined;
  if (read && builtInGenerationSource(def, decl.sourceEntityId)) {
    if (declared?.relation !== read)
      return `${entityLabel(lineEntity(read))} rows cannot be read by a button: their module does not say how they are counted.`;
    source = declared.quantity;
  }
  const admission = generationTargetOf(v6, create.entityId)?.lines;
  const target =
    create.lines && admission?.relation === create.lines.toRelationId
      ? admission.quantity
      : undefined;
  const has = (from: string | null, to: string | null) =>
    copies.some(
      (p) => (from === null || p.from === from) && (to === null || p.to === to),
    );
  let unit: LineUnit | undefined;
  if (source) {
    const s = source;
    const stray =
      target &&
      copies.find((p) => p.to === target.fieldId && p.from !== s.fieldId);
    if (stray)
      return `Only ${labelOf(s.fieldId)} can be copied into ${labelOf(target.fieldId)}: another number of the line is not known to be counted in its unit.`;
    for (const copy of copies.filter((p) => p.from === s.fieldId)) {
      if (!target || copy.to !== target.fieldId) {
        // Copied into anything but a declared quantity: its unit travels.
        const travels =
          'fieldId' in s.unit
            ? has(s.unit.fieldId, null)
            : has(s.itemFieldId, null);
        if (!travels)
          return `Copy ${labelOf('fieldId' in s.unit ? s.unit.fieldId : s.itemFieldId)} beside ${labelOf(s.fieldId)}, so the number keeps its unit.`;
        continue;
      }
      const t = target;
      if (!has(s.itemFieldId, t.itemFieldId))
        return `Copy ${labelOf(s.itemFieldId)} into ${labelOf(t.itemFieldId)} beside ${labelOf(s.fieldId)}, so the quantity keeps its item.`;
      if ('fieldId' in s.unit && 'fieldId' in t.unit) {
        if (!has(s.unit.fieldId, t.unit.fieldId))
          return `Copy ${labelOf(s.unit.fieldId)} into ${labelOf(t.unit.fieldId)} beside ${labelOf(s.fieldId)}, so the quantity keeps its unit.`;
      } else if ('fieldId' in s.unit && 'itemBaseUnitFieldId' in t.unit) {
        const baseId = t.unit.itemBaseUnitFieldId;
        const base = v6.fields.find((f) => f.fieldId === baseId && isActive(f));
        if (!base)
          return `${entityLabel(lineEntity(create.lines!.toRelationId))} counts in the item's own unit, which this release cannot read.`;
        unit = {
          fromFieldId: s.unit.fieldId,
          itemFieldId: s.itemFieldId,
          baseUnitFieldId: base.fieldId,
        };
      } else if ('itemBaseUnitFieldId' in s.unit && 'fieldId' in t.unit) {
        return `${labelOf(t.unit.fieldId)} must be filled beside ${labelOf(t.fieldId)}, and ${entityLabel(lineEntity(read!))} rows hold no unit.`;
      } else if (
        'itemBaseUnitFieldId' in s.unit &&
        'itemBaseUnitFieldId' in t.unit &&
        s.unit.itemBaseUnitFieldId !== t.unit.itemBaseUnitFieldId
      )
        return `${labelOf(s.fieldId)} cannot be copied into ${labelOf(t.fieldId)}: they are counted in different units.`;
    }
  } else if (
    target &&
    'fieldId' in target.unit &&
    has(null, target.fieldId) &&
    !has(null, target.unit.fieldId)
  )
    // A number with no unit of its own is copied with the unit it means.
    return `Fill ${labelOf(target.unit.fieldId)} beside ${labelOf(target.fieldId)}, so the quantity keeps its unit.`;
  return unit ? { unit } : {};
}

/** A button that makes one record of an owner's type from one record, once. */
const makesOneOnce = (target: DocumentGenerationDeclaration['target']) =>
  target.kind === 'create' &&
  target.repeat === 'once' &&
  !target.lines &&
  !target.ownLine &&
  !target.perLine &&
  !target.perLinked &&
  /:entity\.custom_/u.test(target.entityId);

export function documentGenerationProblem(
  def: VersionedNormalizedApplicationPackage,
  decl: DocumentGenerationDeclaration,
): string | null {
  if (def.languageVersion !== 'v6') return 'Choose a v6 release.';
  const v6 = def as Def;
  const header = (
    entityId: string,
    role: string,
    admitted = false,
    line = false,
  ) => {
    const entity = v6.entities.find((e) => e.entityId === entityId);
    const isLine = v6.relations.some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        r.sourceEntity.targetId === entityId &&
        isActive(r),
    );
    if (
      !entity ||
      !isActive(entity) ||
      // X5-DOCGEN-3b: an admitted built-in target's company ownership is
      // pinned by the compiler (generationTargetProblems), not declared here.
      (!admitted &&
        (!/:entity\.custom_/u.test(entityId) ||
          (entity as { companyOwnership?: string }).companyOwnership !==
            'entityOwned')) ||
      (isLine && !line)
    )
      return `Choose a company-owned record type you built as the ${role}.`;
    return { entityId, label: entity.label };
  };
  // BUILTIN-LINKS-2: a built-in company document may be the source (a sales
  // order raising a purchase order); it raises, it never bills.
  const builtInSource = builtInGenerationSource(def, decl.sourceEntityId);
  // LINE-HOST-1: people may clock on a line; its time is not billed yet.
  const line = lineParent(v6, decl.sourceEntityId);
  if (line && decl.target.kind === 'bill' && decl.target.lines.kind === 'time')
    return `Time clocked on ${String(v6.entities.find((e) => e.entityId === decl.sourceEntityId)?.label)} cannot be billed yet: they are lines of ${line.label}, and only time clocked on the ${line.label} itself can.`;
  // RECORD-FOLLOWS-1: one line makes one record, once: a job for each hired
  // thing. SEVERAL-UNITS-1: and a line whose price rule gives time back has the
  // button that drafts that credit. Everything else a button does starts from
  // the record itself.
  if (
    line &&
    !makesOneOnce(decl.target) &&
    !(
      decl.target.kind === 'unusedTime' &&
      billedLineTypes(v6).has(decl.sourceEntityId)
    )
  )
    return `A button on a line of ${line.label} makes one record, once, and copies nothing but the line itself. Anything else starts from the ${line.label}.`;
  const source = header(
    decl.sourceEntityId,
    'record to raise from',
    builtInSource,
    !!line,
  );
  if (typeof source === 'string') return source;
  if (decl.target.kind === 'credit') {
    const problem = creditProblem(v6, decl, decl.target, source);
    return problem ?? operationProblem(def, decl, source);
  }
  if (decl.target.kind === 'takeBack') {
    const problem = line
      ? `Undo a press on the ${line.label} itself, not on one of its lines.`
      : takeBackProblem(def, decl as TakeBackDeclaration);
    return problem ?? operationProblem(def, decl, source);
  }
  if (decl.target.kind === 'moveLines') {
    const problem = line
      ? `Move lines from the ${line.label} itself, not from one of its lines.`
      : lineMoveProblem(def, decl as LineMoveDeclaration);
    return problem ?? operationProblem(def, decl, source);
  }
  if (givesTimeBack(decl.target)) {
    const problem = unusedTimeProblem(v6, decl, decl.target, source);
    return problem ?? operationProblem(def, decl, source);
  }
  if (builtInSource && decl.target.kind === 'bill')
    return `${source.label} cannot bill onto an invoice from a button; choose a record to create.`;
  if (decl.target.kind === 'bill') {
    const problem =
      billProblem(v6, decl, decl.target, source) ?? chargedTwiceProblem(v6);
    return problem ?? operationProblem(def, decl, source);
  }
  if (decl.target.kind === 'collect') {
    const problem =
      collectProblem(v6, decl, decl.target, source) ?? chargedTwiceProblem(v6);
    return problem ?? operationProblem(def, decl, source);
  }
  const create = decl.target;
  // X5-DOCGEN-3b (design note §3b): a built-in record type is a target only
  // when its own module admits its create (`generationTarget`), never by name.
  const builtIn = !/:entity\.custom_/u.test(create.entityId);
  const admission = generationTargetOf(v6, create.entityId);
  if (!builtIn && admission)
    return "Only a built-in record type's own module can offer it to a button.";
  const target = header(
    create.entityId,
    'record to create',
    builtIn && !!admission,
  );
  if (typeof target === 'string') return target;
  // BUILTIN-LINKS-1: a record type may raise a record of its own type (a
  // return visit from a visit) through a link on that type to itself. The
  // loop guard is declared, not measured: the button must be limited to
  // states other than the one a new record starts in, so a record just
  // raised cannot raise again until a person has moved it on, and a chain of
  // raises never runs by itself.
  if (source.entityId === target.entityId) {
    const machine = v6.stateMachines.find(
      (m) => m.entity.targetId === source.entityId && isActive(m),
    );
    if (
      !machine ||
      !decl.gateStateIds?.length ||
      decl.gateStateIds.includes(machine.initialState.targetId)
    )
      return `${decl.label} makes another ${source.label} from this one; limit the button to states a new ${source.label} does not start in, so a record just raised cannot raise again by itself.`;
  }
  // MANY-MAKERS-1: one record per record that names this one.
  let perLinked: DocumentGenerationHolder | undefined;
  if (create.perLinked) {
    const { relationId, stateIds } = create.perLinked;
    if (create.lines || create.perLine)
      return `${decl.label} makes one record for each linked record; it cannot also read a line table.`;
    if (create.repeat !== 'once')
      return `${decl.label} makes one record for each linked record once; it never makes a second one for the same record.`;
    const link = v6.relations.find(
      (r) =>
        r.relationId === relationId &&
        r.ownership === 'reference' &&
        r.targetEntity.targetId === source.entityId &&
        isActive(r),
    );
    if (!link)
      return `Choose a link by which other records name a ${source.label}.`;
    const linked = header(link.sourceEntity.targetId, 'linked record');
    if (typeof linked === 'string') return linked;
    if (
      linked.entityId === source.entityId ||
      linked.entityId === target.entityId
    )
      return `${decl.label} makes a ${target.label} for each record that names a ${source.label}; choose three different record types.`;
    const states = statesOf(v6, linked.entityId);
    if (!stateIds.length || stateIds.some((s) => !states.has(s)))
      return `Choose the stages of ${linked.label} in which it gets a ${target.label}.`;
    perLinked = linked;
  }
  // The link back names the record it was made for: the linked one, if any.
  const madeFor = perLinked ?? source;
  const back =
    create.backLinkRelationId === undefined
      ? undefined
      : v6.relations.find(
          (r) =>
            r.relationId === create.backLinkRelationId &&
            r.ownership === 'reference' &&
            r.sourceEntity.targetId === target.entityId &&
            r.targetEntity.targetId === madeFor.entityId &&
            isActive(r),
        );
  // D2(b): a built-in target may go without a back link (the once-store
  // keeps what was raised from what); a tenant target never does, and nor
  // does one made for linked records: one made by hand is found by its link.
  if (
    !back &&
    (!builtIn || perLinked || create.backLinkRelationId !== undefined)
  )
    return `Choose a link on ${target.label} to ${madeFor.label}, so the new record points back.`;
  const stamp = new Set(
    builtIn ? (admission?.stamp ?? []) : (create.stampFieldIds ?? []),
  );
  if (
    !builtIn &&
    [...stamp].some(
      (id) =>
        !v6.fields.some(
          (f) =>
            f.fieldId === id &&
            f.entity.targetId === target.entityId &&
            f.fieldType.kind === 'dateTimeFieldType' &&
            isActive(f),
        ),
    )
  )
    return `Choose a date and time of ${target.label} for the moment the button is pressed.`;
  if (builtIn) {
    if (create.repeat !== 'once')
      return `${decl.label} raises a ${target.label} once per record; it cannot raise one on every press.`;
    if (
      canonicalize([...(create.stampFieldIds ?? [])].sort()) !==
      canonicalize([...stamp].sort())
    )
      return `${decl.label} must stamp the fields ${target.label} declares.`;
    const allowed = new Set(admission!.fields);
    const lineAllowed = new Set(admission!.lines?.fields ?? []);
    const labelOf = (id: string) =>
      v6.fields.find((f) => f.fieldId === id)?.label ?? id;
    const outside = create.header.find(
      (p) => !allowed.has(p.to) && !stamp.has(p.to),
    );
    if (outside)
      return `${labelOf(outside.to)} cannot be filled by a button on ${target.label}.`;
    for (const list of createdLists(create)) {
      if (admission!.lines?.relation !== list.toRelationId)
        return `${target.label} lines cannot be filled by a button.`;
      const lineOutside = lineCopies(list).find((p) => !lineAllowed.has(p.to));
      if (lineOutside)
        return `${labelOf(lineOutside.to)} cannot be filled by a button on ${target.label}.`;
    }
  }
  if (decl.gateWhen) {
    const refused = recordConditionRefusal(v6, source.entityId, decl.gateWhen);
    if (refused) return refused;
  }
  if (decl.gateStateIds) {
    const machine = v6.stateMachines.find(
      (m) => m.entity.targetId === source.entityId && isActive(m),
    );
    const states = new Set<string>(machine?.states.map((s) => s.stateId) ?? []);
    if (decl.gateStateIds.some((s) => !states.has(s)))
      return `Choose states of ${source.label} for when the button can be used.`;
  }
  // X5-DOCGEN-3a (design note §Stored shape): one record per source line.
  let perLine: DocumentGenerationHolder | undefined;
  if (create.perLine) {
    if (create.lines)
      return `${decl.label} raises one record per line and copies line values into it; it cannot also copy lines into a line table.`;
    if (create.repeat !== 'once')
      return `${decl.label} raises one record per line once; a line is never raised twice.`;
    perLine = lineTable(v6, source.entityId, create.perLine.relationId);
    if (!perLine)
      return `Choose a line table of ${source.label} to raise one record per line from.`;
  }
  // Every copy of the button, target to source (header and line IDs differ).
  const copiedWith = (list?: DocumentGenerationCreateLines) =>
    new Map(
      [...create.header, ...(list ? lineCopies(list) : [])].map(
        (p) => [p.to, p.from] as const,
      ),
    );
  const wide: Wide | undefined = builtIn ? undefined : {};
  const headerProblem = mappingProblem(
    v6,
    create.header,
    perLinked ? [source, perLinked] : perLine ? [source, perLine] : source,
    target,
    new Set([
      ...(back ? [back.relationId] : []),
      ...stamp,
      ...(create.mark ? [create.mark.fieldId] : []),
    ]),
    copiedWith(create.lines),
    builtIn,
    wide,
  );
  if (headerProblem) return headerProblem;
  const marked = markProblem(v6, decl, create, target, stamp);
  if (marked) return marked;
  const own = create.ownLine;
  if (own) {
    if (create.lines || create.perLine || builtIn)
      return `${decl.label} makes one line from the record itself; it cannot copy lines as well.`;
    const toLines = lineTable(v6, target.entityId, own.toRelationId);
    if (!toLines) return `Choose a line table of ${target.label} to copy into.`;
    const item =
      own.unit &&
      v6.relations.find((r) => r.relationId === own.unit!.itemRelationId);
    const textOf = (id: string, entityId: string | undefined) =>
      v6.fields.some(
        (f) =>
          f.fieldId === id &&
          f.entity.targetId === entityId &&
          f.fieldType.kind === 'textFieldType' &&
          isActive(f),
      );
    if (
      own.unit &&
      (!item ||
        !isActive(item) ||
        item.sourceEntity.targetId !== source.entityId ||
        item.cardinality !== 'manyToOne' ||
        !textOf(own.unit.baseUnitFieldId, item.targetEntity.targetId) ||
        !textOf(own.unit.toFieldId, toLines.entityId))
    )
      return `Choose the item of ${source.label} whose own unit the new line is counted in.`;
    const problem = mappingProblem(
      v6,
      own.map,
      source,
      toLines,
      new Set([
        toLines.relation.relationId,
        docgenLineNumberFieldId(toLines.entityId),
        ...(own.unit ? [own.unit.toFieldId] : []),
      ]),
      new Map(own.map.map((p) => [p.to, p.from] as const)),
    );
    if (problem) return problem;
  }
  if (create.moreLines && !create.lines)
    return `${decl.label} copies more lists only beside its first one.`;
  const lists = createdLists(create);
  const twice = listsProblem(v6, decl.label, lists);
  if (twice) return twice;
  if (create.moreLines) {
    const other = documentGenerationsOf(def).find((one) =>
      sharesList(decl, one),
    );
    if (other)
      return `${decl.label} and ${other.label} both copy the same lines of ${source.label} into a ${target.label}. Let each copy lists of its own.`;
  }
  for (const lines of lists) {
    const fromLines = lineTable(v6, source.entityId, lines.fromRelationId);
    if (!fromLines) return `Choose a line table of ${source.label} to copy.`;
    const toLines = lineTable(v6, target.entityId, lines.toRelationId);
    if (!toLines) return `Choose a line table of ${target.label} to copy into.`;
    const short = lines.shortfall;
    if (short) {
      const fieldOf = (id: string) =>
        v6.fields.find(
          (f) =>
            f.fieldId === id &&
            f.entity.targetId === fromLines.entityId &&
            isActive(f),
        );
      const needed = fieldOf(short.neededFieldId);
      const have = fieldOf(short.haveFieldId);
      const into = v6.fields.find(
        (f) =>
          f.fieldId === short.toFieldId &&
          f.entity.targetId === toLines.entityId &&
          isActive(f),
      );
      const numeric = (f: Field | undefined): f is Field =>
        f?.fieldType.kind === 'exactDecimalFieldType' ||
        f?.fieldType.kind === 'quantityFieldType';
      // COPY-LEFT-1: what it has may be worked out from the records that link
      // to it; then it is a number of the same kind as the one it goes into.
      if (readOnlyComputed(v6).has(short.haveFieldId)) {
        if (!numeric(needed) || amountCurrency(v6, needed))
          return `Choose a stored quantity of ${fromLines.label} for what a line needs.`;
        const unfit =
          into &&
          shortfallTotalChecker(v6)(
            fromLines.entityId,
            short.haveFieldId,
            into,
          );
        if (unfit) return unfit;
        const uncounted =
          into &&
          shortfallCountsProblem(
            v6,
            {
              fieldId: short.haveFieldId,
              toLineEntityId: toLines.entityId,
              intoFieldId: short.toFieldId,
              link: lines.backLinkRelationId,
              again: create.repeat === 'eachPress',
            },
            into,
          );
        if (uncounted) return uncounted;
      } else if (
        !numeric(needed) ||
        !numeric(have) ||
        needed.fieldId === have.fieldId ||
        needed.fieldType.kind !== have.fieldType.kind
      )
        return `Choose two different stored numbers of ${fromLines.label}, counted alike, for what a line needs and what it has.`;
      // Both operands copy into the target field (the needed one through the
      // line copies below), so the difference fits its decimals and unit.
      const haveProblem = have && into && copyProblem(have, into);
      if (haveProblem) return haveProblem;
    }
    if (
      lines.backLinkRelationId !== undefined &&
      !v6.relations.some(
        (r) =>
          r.relationId === lines.backLinkRelationId &&
          r.ownership === 'reference' &&
          r.sourceEntity.targetId === toLines.entityId &&
          r.targetEntity.targetId === fromLines.entityId &&
          isActive(r),
      )
    )
      return `Choose a link on ${toLines.label} to ${fromLines.label}, so each new line points back.`;
    const problem = mappingProblem(
      v6,
      lineCopies(lines),
      fromLines,
      toLines,
      new Set([
        toLines.relation.relationId,
        docgenLineNumberFieldId(toLines.entityId),
        ...(lines.backLinkRelationId ? [lines.backLinkRelationId] : []),
      ]),
      copiedWith(lines),
      builtIn,
      wide,
    );
    if (problem) return problem;
  }
  // BUILTIN-LINKS-2 (review S1): the line quantity keeps its unit.
  for (const list of lists.length ? lists : [undefined]) {
    const unitNeed = docgenLineUnit(def, decl, list);
    if (typeof unitNeed === 'string') return unitNeed;
    if (
      canonicalize(unitNeed.unit ?? null) === canonicalize(list?.unit ?? null)
    )
      continue;
    return `${decl.label} must check each line's unit as ${target.label} declares.`;
  }
  return (
    createdFilesProblem(def, { ...decl, target: create }) ??
    operationProblem(def, decl, source)
  );
}

/** The choices a button may write into a record it makes: not worked out, and
 * not the stage, which only an action changes. */
export function markFields(
  def: VersionedNormalizedApplicationPackage,
  entityId: string,
): readonly {
  readonly fieldId: string;
  readonly label: string;
  readonly options: readonly {
    readonly optionId: string;
    readonly label: string;
  }[];
}[] {
  if (def.languageVersion !== 'v6') return [];
  const v6 = def as Def;
  const written = serverWritten(v6);
  return v6.fields.flatMap(({ fieldId, label, fieldType, entity, ...rest }) =>
    entity.targetId === entityId &&
    isActive(rest) &&
    fieldType.kind === 'enumFieldType' &&
    !written.has(fieldId)
      ? [{ fieldId, label, options: fieldType.options }]
      : [],
  );
}

/**
 * RECORD-FOLLOWS-2: two buttons that make one record of the same type from the
 * whole of the same one. The store takes both for one thing raised twice, so
 * the company names the choice that tells them apart: each writes its own.
 */
export const toldApart = (
  one: DocumentGenerationDeclaration['target'],
  two: DocumentGenerationDeclaration['target'],
): boolean =>
  one.kind === 'create' &&
  two.kind === 'create' &&
  one.mark !== undefined &&
  one.mark.fieldId === two.mark?.fieldId &&
  one.mark.optionId !== two.mark.optionId;

/**
 * What a button's record answers for in the once-store (0274, 0328).
 *
 * OUTSIDE-1-A5: of a button with several lists it is the first one only. That
 * holds because no two buttons share a list (`besideProblem`, `sharesList`) and
 * the lists of a live button cannot be edited. Whoever lets them be edited has
 * to give the mark another name first: with another first list the store would
 * no longer know the record, and the next press would make a second one.
 */
export const raisedTable = ({
  operationId,
  target,
}: Pick<DocumentGenerationDeclaration, 'operationId' | 'target'>): string =>
  target.kind !== 'create'
    ? ''
    : (target.lines?.fromRelationId ?? (target.mark ? operationId : ''));

function markProblem(
  v6: Def,
  decl: DocumentGenerationDeclaration,
  create: DocumentGenerationCreateTarget,
  target: DocumentGenerationHolder,
  stamp: ReadonlySet<string>,
): string | null {
  if (!create.mark) return null;
  if (!plainCreate(create))
    return `${decl.label} copies lines or makes several records; it cannot write a choice as well.`;
  const { fieldId, optionId } = create.mark;
  const field = markFields(v6, target.entityId).find(
    (one) => one.fieldId === fieldId && !stamp.has(fieldId),
  );
  if (!field)
    return `Choose a choice field of ${target.label} for ${decl.label} to write.`;
  if (!field.options.some((one) => one.optionId === optionId))
    return `Choose one of the choices of ${field.label} for ${decl.label} to write.`;
  const others = documentGenerationsOf(v6).filter(
    (one) =>
      one.operationId !== decl.operationId &&
      one.target.kind === 'create' &&
      one.target.entityId === create.entityId,
  );
  const beside = others.filter(
    (one) => one.sourceEntityId === decl.sourceEntityId,
  );
  const twin = beside.find((one) => !toldApart(one.target, create));
  if (twin)
    return `${decl.label} and ${twin.label} both make a ${target.label} from the same record. Let each write a choice of its own into the same field, so they can be told apart.`;
  // One made "for each linked record" answers for whatever is made from it.
  const each = others.find(
    ({ target: { ...one } }) =>
      one.kind === 'create' &&
      one.perLinked !== undefined &&
      v6.relations.find((r) => r.relationId === one.perLinked!.relationId)
        ?.sourceEntity.targetId === decl.sourceEntityId,
  );
  return beside.length && each
    ? `${each.label} makes one ${target.label} for each of these records, so two buttons that each make one of their own cannot stand beside it.`
    : null;
}

/**
 * DOCUMENT-FROM-SOURCE-1: the line copies a Raise makes, the shortfall's
 * difference included (it is copied as the needed field, so every pair rule
 * and the required-field check apply to it).
 */
function lineCopies(
  lines: NonNullable<
    Extract<
      DocumentGenerationDeclaration['target'],
      { kind: 'create' }
    >['lines']
  >,
): readonly DocumentGenerationCreateMapping[] {
  return lines.shortfall
    ? [
        ...lines.map,
        { from: lines.shortfall.neededFieldId, to: lines.shortfall.toFieldId },
      ]
    : lines.map;
}

/** The button's own operation: a docgen capability reading the source. */
function operationProblem(
  def: VersionedNormalizedApplicationPackage,
  decl: DocumentGenerationDeclaration,
  source: DocumentGenerationHolder,
): string | null {
  const v6 = def as Def;
  const op = v6.operations.find((o) => o.operationId === decl.operationId);
  const read = op && v6.queries.find((q) => q.queryId === op.readBack.targetId);
  if (
    !op ||
    !isActive(op) ||
    op.effect.kind !== 'registeredCapabilityEffect' ||
    op.effect.capability.targetId !== DOCGEN_CAPABILITY ||
    read?.sourceEntity.targetId !== source.entityId
  )
    return `${decl.label} has no button operation reading ${source.label}.`;
  // D7, fix round 1: a bill press drafts money onto an invoice, so a person
  // confirms it; a compiled package cannot declare it with confirmation none.
  if (decl.target.kind !== 'create' && op.confirmation !== 'humanRequired')
    return decl.target.kind === 'takeBack'
      ? `${decl.label} calls records off; a person must confirm each press.`
      : decl.target.kind === 'moveLines'
        ? `${decl.label} moves lines between records; a person must confirm each press.`
        : `${decl.label} bills money; a person must confirm each press.`;
  if (
    decl.target.kind === 'create' &&
    decl.target.perLinked &&
    op.confirmation !== 'humanRequired'
  )
    return `${decl.label} makes many records at once; a person must confirm each press.`;
  const twin = documentGenerationsOf(def).filter(
    (g) => g.operationId === decl.operationId,
  );
  if (twin.length > 1) return `${decl.label} is declared twice.`;
  return null;
}

/** Every generation's refusal, in declaration order (the compiler's view). */
export function documentGenerationProblems(
  def: VersionedNormalizedApplicationPackage,
): readonly { readonly operationId: string; readonly message: string }[] {
  return documentGenerationsOf(def).flatMap((decl) => {
    const message =
      documentGenerationProblem(def, decl) ??
      readyStagesProblem(def, decl) ??
      billRulesProblem(def, decl);
    return message ? [{ operationId: decl.operationId, message }] : [];
  });
}

/** STAGE-BILLS-1: why a button cannot follow these rules, or null. */
export function billRulesProblem(
  def: VersionedNormalizedApplicationPackage,
  decl: DocumentGenerationDeclaration,
): string | null {
  const { rules, target } = decl;
  if (!rules) return null;
  const v6 = def as Def;
  // TIME-PRICE-1: every button that bills may say it, that of time too.
  if (rules.workedOut) {
    const problem = workedOutProblem(v6, decl, rules.workedOut);
    if (problem) return problem;
    if (Object.keys(rules).length === 1) return null;
  }
  if (target.kind !== 'bill' || target.lines.kind === 'time')
    return `“${decl.label}” does not bill the lines of a record, so no line can say how it is billed.`;
  const { lines } = target;
  const source = v6.entities.find((e) => e.entityId === decl.sourceEntityId);
  const table = lineTable(v6, decl.sourceEntityId, lines.relationId);
  if (!source || !table)
    return 'Choose a button that bills the lines of a record.';
  const { marks, difference, deposit, upTo } = rules;
  if (upTo) {
    const states = statesOf(v6, source.entityId);
    if (lines.kind !== 'relation' || !lines.share)
      return `“${decl.label}” does not bill in shares, so no stage says up to which percent.`;
    if (
      new Set(upTo.map(({ stateId }) => stateId)).size !== upTo.length ||
      upTo.some(
        ({ stateId, percent }) =>
          !states.has(stateId) || Number(percent) > 100 || Number(percent) <= 0,
      )
    )
      return `Choose stages of ${source.label}, each once, and a percent above 0 and up to 100 for each.`;
  }
  if (marks) {
    const choice = v6.fields.find(
      (f) =>
        f.fieldId === marks.fieldId &&
        f.entity.targetId === table.entityId &&
        isActive(f),
    );
    if (choice?.fieldType.kind !== 'enumFieldType')
      return `Choose a choice of ${table.label} that says what a line is.`;
    const options: ReadonlySet<string> = new Set<string>(
      choice.fieldType.options.map((o) => o.optionId),
    );
    const named = [
      ...(marks.agreed ?? []),
      ...(marks.extra ?? []),
      ...(marks.never ?? []),
    ];
    const waiting = (marks.waits ?? []).map(({ optionId }) => optionId);
    if (!named.length && !waiting.length)
      return `Say what at least one “${choice.label}” means.`;
    if (
      [...named, ...waiting].some((one) => !options.has(one)) ||
      new Set(named).size !== named.length ||
      new Set(waiting).size !== waiting.length ||
      waiting.some(
        (one) => marks.agreed?.includes(one) || marks.never?.includes(one),
      )
    )
      return `Give each “${choice.label}” one meaning. Only an ordinary line or an extra can wait.`;
    // What a line is holds for the line, whichever button bills it.
    const other = documentGenerationsOf(def).find(
      (g) =>
        g.operationId !== decl.operationId &&
        g.target.kind === 'bill' &&
        g.target.lines.kind !== 'time' &&
        g.target.lines.relationId === lines.relationId &&
        canonicalize((g.rules?.marks ?? null) as never) !==
          canonicalize(marks as never),
    );
    if (other)
      return `“${other.label}” bills ${table.label} too, so its lines mean the same there. Say it of both buttons.`;
    const priced =
      marks.agreed &&
      documentGenerationsOf(def).find(
        (g) =>
          g.sourceEntityId === source.entityId &&
          g.target.kind === 'bill' &&
          g.target.lines.kind === 'relation' &&
          g.target.lines.share,
      );
    if (priced)
      return `“${priced.label}” bills an agreed price of ${source.label} in shares, so there is no agreed total beside it.`;
    // What was taken has a price for each piece, never one for the record.
    if (marks.agreed && lines.kind === 'taken')
      return `“${decl.label}” bills what was taken from stock. Put the agreed total on a list that is billed by its amount.`;
    for (const { until } of marks.waits ?? []) {
      if (until.kind === 'back') {
        if (!bookedRoles(v6, decl.sourceEntityId).length)
          return `${source.label} books nothing, so nothing of it comes back.`;
        continue;
      }
      const link = v6.relations.find(
        (r) => (r.relationId as string) === until.relationId && isActive(r),
      );
      const other =
        link &&
        (link.sourceEntity.targetId === source.entityId ||
        link.sourceEntity.targetId === table.entityId
          ? link.targetEntity.targetId
          : link.targetEntity.targetId === source.entityId
            ? link.sourceEntity.targetId
            : undefined);
      if (!link || link.ownership !== 'reference' || !other)
        return `Choose a link between ${source.label} or its lines and the record a line waits for.`;
      const states = statesOf(v6, other);
      if (until.stateIds.some((id) => !states.has(id)))
        return `Choose stages of ${v6.entities.find((e) => e.entityId === other)?.label ?? 'that record'}.`;
    }
  }
  /** An amount in cents, in the currency the button bills in. */
  const amountOf = (entityId: string, fieldId: string): Field | null => {
    const field = v6.fields.find(
      (f) =>
        (f.fieldId as string) === fieldId &&
        (f.entity.targetId as string) === entityId &&
        isActive(f),
    );
    const currency = field && lineAmountCurrency(v6, field);
    return field &&
      currency &&
      (field.fieldType.kind === 'moneyFieldType' ||
        field.fieldType.kind === 'exactDecimalFieldType') &&
      !('scale' in field.fieldType && field.fieldType.scale > 2) &&
      (currency.kind === 'fixed'
        ? 'code' in target.currency &&
          target.currency.code === currency.currencyCode
        : 'fieldId' in target.currency &&
          (entityId !== source.entityId && entityId !== table.entityId
            ? true
            : target.currency.fieldId === currency.fieldId))
      ? field
      : null;
  };
  if (difference) {
    if (lines.kind !== 'relation' || lines.share)
      return `A difference is charged on for lines that are billed whole, and “${decl.label}” does not.`;
    const expected = amountOf(table.entityId, difference.expectedFieldId);
    const actual = amountOf(table.entityId, difference.actualFieldId);
    if (!expected || !actual || expected.fieldId === actual.fieldId)
      return `Choose two amounts of ${table.label}, in cents and in the currency that is billed: what it was to cost, and what it did cost.`;
    if (!lines.words)
      return `Say first what each line of “${decl.label}” is for: a difference is a line of its own that says why.`;
    if (
      [expected.fieldId, actual.fieldId].includes(lines.amountFieldId as never)
    )
      return `Choose costs of ${table.label}, not the amount “${decl.label}” bills.`;
    if (difference.bought) {
      const link = v6.relations.find(
        (r) =>
          (r.relationId as string) === difference.bought!.relationId &&
          r.ownership === 'reference' &&
          r.cardinality === 'manyToOne' &&
          isActive(r),
      );
      const ends: readonly (string | undefined)[] = [
        link?.sourceEntity.targetId,
        link?.targetEntity.targetId,
      ];
      const orders = orderedCostProblem(def)
        ? []
        : bindOrderedCosts(def).filter(
            (one) =>
              one.entityId === source.entityId &&
              ends.includes(table.entityId) &&
              one.lineEntityId ===
                (ends[0] === table.entityId ? ends[1] : ends[0]),
          );
      if (!orders.length)
        return `Choose a link between ${table.label} and the lines of an order whose cost counts for ${source.label}. Say that first: “Ordered cost”.`;
      if (orders.length > 1)
        return `The lines of that order count for ${source.label} by more than one link, so it is not known which of them says what is still to come. Keep one under “Ordered cost”.`;
    }
  }
  if (deposit) {
    if (lines.kind !== 'relation' || !lines.share || lines.share.depositFieldId)
      return `A deposit follows lines that are billed in shares and have no deposit of their own, and “${decl.label}” does not bill such lines.`;
    // Which of the lines were taken up is what the stages of the button say:
    // without them the first one billed would take all of the deposit.
    if (!decl.gateStateIds?.length)
      return `Say first in which stages “${decl.label}” bills: a deposit is shared among the lines of the records in those stages.`;
    const link =
      deposit.relationId === undefined
        ? undefined
        : v6.relations.find(
            (r) =>
              r.relationId === deposit.relationId &&
              r.ownership === 'reference' &&
              r.sourceEntity.targetId === source.entityId &&
              isActive(r),
          );
    if (deposit.relationId !== undefined && !link)
      return `Choose the link from ${source.label} to the record its deposit is agreed on.`;
    const holder: string = link?.targetEntity.targetId ?? source.entityId;
    const kept = amountOf(holder, deposit.fieldId);
    if (!kept)
      return 'Choose the amount the deposit is kept in, in cents and in the currency that is billed.';
    const currency = lineAmountCurrency(v6, kept);
    if (
      (deposit.currencyFieldId ?? null) !==
      (link && currency?.kind === 'stored' ? currency.fieldId : null)
    )
      return 'The deposit names the field that says its currency, where it stands on another record.';
  }
  return null;
}

/** TIME-PRICE-1: why a line cannot be worked out from others, or null. */
function workedOutProblem(
  def: Def,
  decl: DocumentGenerationDeclaration,
  worked: readonly WorkedLine[],
): string | null {
  const { target, sourceEntityId } = decl;
  const source = def.entities.find((e) => e.entityId === sourceEntityId);
  if (target.kind !== 'bill' || !source)
    return `“${decl.label}” does not bill a record, so no line of a bill can be worked out.`;
  const bound = bindOpenItems(def);
  const issue =
    bound.status === 'bound'
      ? [...bound.binding.operations.values()].find(
          (one) =>
            isOpenItemIssue(one) &&
            one.item.entityId === target.documentEntityId,
        )
      : undefined;
  const document = def.entities.find(
    (e) => e.entityId === target.documentEntityId,
  );
  if (!isOpenItemIssue(issue) || !issue.item.lines || !document)
    return 'Choose an invoice with lines.';
  const docLines = issue.item.lines;
  const computed = readOnlyComputed(def);
  const stored = (entityId: string, fieldId: string) =>
    def.fields.find(
      (f) =>
        (f.fieldId as string) === fieldId &&
        (f.entity.targetId as string) === entityId &&
        isActive(f),
    );
  const plain = (field: Field | undefined): boolean =>
    field?.fieldType.kind === 'exactDecimalFieldType' ||
    field?.fieldType.kind === 'integerFieldType';
  /** The buttons whose lines can stand on one draft with this one's. */
  const beside = documentGenerationsOf(def).flatMap((g) =>
    g.sourceEntityId === sourceEntityId &&
    g.target.kind === 'bill' &&
    g.target.documentEntityId === target.documentEntityId
      ? [{ operationId: g.operationId, target: g.target, rules: g.rules }]
      : [],
  );
  const every = beside.flatMap((g) => g.rules?.workedOut ?? []);
  if (
    new Set(every.map(({ id }) => id)).size !== every.length ||
    new Set(every.map(({ name }) => name.toLowerCase())).size !== every.length
  )
    return `Give each worked-out line on ${document.label} a name of its own.`;
  const choiceProblem = (
    table: { readonly entityId: string; readonly label: string },
    one: { readonly fieldId: string; readonly optionIds: readonly string[] },
  ): string | null => {
    const choice = stored(table.entityId, one.fieldId);
    if (choice?.fieldType.kind !== 'enumFieldType')
      return `Choose a choice of ${table.label} that says what kind of line it is.`;
    const options = new Set<string>(
      choice.fieldType.options.map((o) => o.optionId),
    );
    return new Set(one.optionIds).size !== one.optionIds.length ||
      one.optionIds.some((id) => !options.has(id))
      ? `Choose answers of “${choice.label}”, each once.`
      : null;
  };
  for (const line of worked) {
    const { name, amount, of, unless } = line;
    const said = `“${name}”`;
    if ('fieldId' in amount.value) {
      if (!plain(stored(sourceEntityId, amount.value.fieldId)))
        return `Choose a plain number of ${source.label} for ${said}, or write the number down.`;
    } else if (
      Number(amount.value.number) <= 0 ||
      (amount.kind === 'percent' && Number(amount.value.number) > 100)
    )
      return amount.kind === 'percent'
        ? `Give ${said} a percentage above 0 and up to 100.`
        : `Give ${said} an amount above 0 for each hour.`;
    const seen = new Set<string>();
    for (const one of of) {
      const key = canonicalize(
        (one.kind === 'time'
          ? 'time'
          : [one.relationId, one.only?.fieldId ?? null]) as never,
      );
      if (seen.has(key))
        return `Name each kind of line once for ${said}, with all its answers together.`;
      seen.add(key);
      if (one.kind === 'time') {
        if (!beside.some((g) => g.target.lines.kind === 'time'))
          return `No button bills the time of ${source.label} onto ${document.label}, so ${said} cannot count it.`;
        continue;
      }
      const table = lineTable(def, sourceEntityId, one.relationId);
      const bills = beside.filter(
        (g) =>
          g.target.lines.kind !== 'time' &&
          g.target.lines.relationId === one.relationId,
      );
      if (!table || !bills.length)
        return `Choose a list of ${source.label} that is billed onto ${document.label} for ${said}.`;
      // Of one list either all lines count, or some by one choice of theirs.
      if (
        of.some(
          (other) =>
            other !== one &&
            other.kind === 'lines' &&
            other.relationId === one.relationId,
        )
      )
        return `Name ${table.label} once for ${said}, with all its answers together.`;
      if (one.only) {
        const problem = choiceProblem(table, one.only);
        if (problem) return problem;
      }
      if ((amount.kind === 'perHour') !== (one.hoursFieldId !== undefined))
        return amount.kind === 'perHour'
          ? `Say which number of ${table.label} is its hours: ${said} is an amount for each hour billed.`
          : `${said} is a percentage, so it counts no hours of ${table.label}.`;
      if (one.hoursFieldId !== undefined) {
        const hours = stored(table.entityId, one.hoursFieldId);
        if (!plain(hours) && hours?.fieldType.kind !== 'quantityFieldType')
          return `Choose a number of ${table.label} for the hours ${said} counts.`;
        if (
          bills.some(
            (g) =>
              g.target.lines.kind !== 'relation' ||
              g.target.lines.share !== undefined,
          )
        )
          return `${table.label} is billed in parts, which say no hours of their own, so ${said} cannot count them.`;
      }
    }
    if (unless) {
      const table = lineTable(def, sourceEntityId, unless.relationId);
      if (!table)
        return `Choose a list of ${source.label} on which a person may type ${said} themself.`;
      const problem = choiceProblem(table, unless);
      if (problem) return problem;
    }
    // Its text, account and tax on the bill, as for clocked time.
    const roleFieldId = issue.item.posting?.counterRole.lineRoleFieldId;
    const describe = stored(docLines.entityId, line.describeFieldId);
    if (
      describe?.fieldType.kind !== 'textFieldType' ||
      computed.has(describe.fieldId) ||
      serverWritten(def).has(describe.fieldId) ||
      describe.fieldId === roleFieldId ||
      describe.fieldId === issue.item.posting?.counterRole.lineAccountFieldId ||
      taxLineFieldIds(issue.tax).includes(describe.fieldId)
    )
      return `Choose a text of the ${document.label} lines that says what ${said} is.`;
    if (describe.fieldType.maximumLength < WORKED_TEXT_MINIMUM)
      return `${describe.label} holds ${String(describe.fieldType.maximumLength)} characters; ${said} needs ${String(WORKED_TEXT_MINIMUM)}.`;
    if (roleFieldId !== undefined) {
      if (
        !line.role ||
        !(issue.item.posting?.counterRole.allowedRoleIds ?? []).includes(
          line.role.roleId,
        )
      )
        return `${document.label} lines choose their account; choose one it allows for ${said}.`;
    } else if (line.role)
      return `${document.label} has one account for every line; ${said} cannot choose one.`;
    const code = taxedBy(line);
    if (code && !issue.tax)
      return `${document.label} is not taxed; leave the tax code of ${said} out.`;
    if (code && 'code' in code && !TAX_CODE_PATTERN.test(code.code))
      return 'Choose a tax code from the catalog.';
    if (
      code &&
      'fieldId' in code &&
      stored(sourceEntityId, code.fieldId)?.fieldType.kind !== 'textFieldType'
    )
      return `Choose a text of ${source.label} for the tax code of ${said}.`;
    if (code && 'kind' in code && (!issue.tax?.rules || !isTaxKind(code.kind)))
      return issue.tax?.rules
        ? 'Name the kind of line in a few words.'
        : `${document.label} does not work with tax rules; name a tax code instead of a kind of line.`;
    // Nothing else a line of this bill needs may be left empty.
    const filled = new Set<string>([
      docLines.amountFieldId,
      describe.fieldId,
      docgenLineNumberFieldId(docLines.entityId),
      ...(roleFieldId ? [roleFieldId] : []),
      ...taxLineFieldIds(issue.tax),
      ...serverWritten(def),
    ]);
    const required = def.fields.find(
      (f) =>
        isActive(f) &&
        // CHANGE-MUST: a line that is made here is a new record.
        mustBeGiven(f) &&
        f.entity.targetId === docLines.entityId &&
        !filled.has(f.fieldId),
    );
    if (required)
      return `${required.label} is required on the lines of ${document.label}; a worked-out line cannot fill it.`;
  }
  return null;
}

/** The record types that book under this one: itself, and its lines. */
export function bookedRoles(
  def: {
    readonly operations: readonly unknown[];
    readonly relations: readonly Relation[];
  },
  entityId: string,
): readonly string[] {
  const owners = new Set(
    def.operations.flatMap((op) => {
      const booking = (op as { booking?: { ownerEntity?: string } }).booking;
      return booking?.ownerEntity ? [booking.ownerEntity] : [];
    }),
  );
  return [
    entityId,
    ...def.relations
      .filter(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          r.targetEntity.targetId === entityId,
      )
      .map((r) => r.sourceEntity.targetId),
  ].filter((id) => owners.has(id));
}

/** SMALL-GAPS-275: why a button cannot say what is ready to bill, or null. */
export function readyStagesProblem(
  def: VersionedNormalizedApplicationPackage,
  decl: DocumentGenerationDeclaration,
): string | null {
  const { gateStateIds, readyStateIds, target } = decl;
  if (!readyStateIds) return null;
  if (target.kind !== 'bill' || target.lines.kind === 'time')
    return `“${decl.label}” does not bill the lines of a record, so nothing can say what is still to bill.`;
  const states = statesOf(def as Def, decl.sourceEntityId);
  return new Set(readyStateIds).size !== readyStateIds.length ||
    readyStateIds.some(
      (id) => !states.has(id) || (gateStateIds && !gateStateIds.includes(id)),
    )
    ? `Choose stages in which “${decl.label}” can be pressed: a record is ready to bill only where it can be billed.`
    : null;
}

/** The source's lifecycle states (a gate or hold state must be one). */
function statesOf(def: Def, entityId: string): Set<string> {
  const machine = def.stateMachines.find(
    (m) => m.entity.targetId === entityId && isActive(m),
  );
  return new Set<string>(machine?.states.map((s) => s.stateId) ?? []);
}

/** A stored amount's currency, or a money field's own fixed code. */
function lineAmountCurrency(
  def: Def,
  field: Field,
): ReportCurrencyBinding | undefined {
  if (field.fieldType.kind === 'moneyFieldType')
    return { kind: 'fixed', currencyCode: field.fieldType.currencyCode };
  return amountCurrency(def, field);
}

/**
 * PRICED-SUPPLY-1: whether a source line field may fill a discount field of a
 * billed document line: the same kind of value and, for an amount, the
 * currency of the amount that is billed.
 */
export function billDiscountFits(
  def: Def,
  billedAmountFieldId: string,
  from: Field,
  to: Field,
): boolean {
  const billed = def.fields.find((f) => f.fieldId === billedAmountFieldId);
  const own = lineAmountCurrency(def, from);
  if (copyProblem(from, to) || !billed) return false;
  if (!own || !lineAmountCurrency(def, to))
    return !own && !lineAmountCurrency(def, to);
  return (
    canonicalize(own) === canonicalize(lineAmountCurrency(def, billed) ?? null)
  );
}

/**
 * X5-DOCGEN slice 2 (§2.1, §6): the refusal of one `bill` generation, in a
 * plain sentence; null when it binds. Everything the press and the issue
 * fence rely on is checked here, once, for Customize apply and the compiler.
 */
function billProblem(
  def: Def,
  decl: DocumentGenerationDeclaration,
  bill: DocumentGenerationBillTarget,
  source: DocumentGenerationHolder,
): string | null {
  const bound = bindOpenItems(def);
  const issue =
    bound.status === 'bound'
      ? [...bound.binding.operations.values()].find(
          (b) =>
            isOpenItemIssue(b) && b.item.entityId === bill.documentEntityId,
        )
      : undefined;
  const document = def.entities.find(
    (e) => e.entityId === bill.documentEntityId,
  );
  if (
    !document ||
    !isOpenItemIssue(issue) ||
    issue.item.direction !== 'receivable' ||
    issue.item.side !== 'debit' ||
    !issue.item.lines ||
    issue.item.scale < 2
  )
    return 'Choose an invoice type: a receivable with lines.';
  const item = issue.item;
  const docLines = item.lines!;
  if (bill.dated && !item.posting?.documentDateFieldId)
    return `${document.label} has no day of its own, so nothing can fill it in.`;
  // PRICED-SUPPLY-1: a priced line type computes its own amount, so the
  // button copies what the price is made of; one that copies none of it would
  // skip the rules and is refused (BILLING-RULES-REDO-1 fix lane). Clocked time
  // writes its amount itself and copies nothing, so it is always refused.
  const copies = bill.lines.kind === 'relation' ? bill.lines.copy : undefined;
  const priceOperands = pricedOperandIds(def, docLines.entityId);
  if (
    pricedLineEntities(def).has(docLines.entityId) &&
    !(copies ?? []).some((m) => priceOperands.has(m.to))
  )
    return `${document.label}: ${PRICED_LINES_NOT_SUPPLIED}`;
  const fieldOn = (entityId: string, fieldId: string) =>
    def.fields.find(
      (f) =>
        (f.fieldId as string) === fieldId &&
        (f.entity.targetId as string) === entityId &&
        isActive(f),
    );
  const linkOn = (entityId: string, relationId: string) =>
    def.relations.find(
      (r) =>
        r.relationId === relationId &&
        r.sourceEntity.targetId === entityId &&
        r.ownership === 'reference' &&
        isActive(r),
    );
  // The customer: a link of the source to the invoice's customer type.
  const party = def.relations.find(
    (r) => r.relationId === item.counterpartyRelationId,
  );
  // TOGETHER-1: or a link of each line, which then says who is billed for it.
  const billedLines =
    bill.lines.kind === 'time'
      ? undefined
      : lineTable(def, source.entityId, bill.lines.relationId);
  const onLine =
    billedLines && linkOn(billedLines.entityId, bill.counterpartyRelationId);
  const link = linkOn(source.entityId, bill.counterpartyRelationId) ?? onLine;
  if (!link || link.targetEntity.targetId !== party?.targetEntity.targetId)
    return `Choose a link of ${source.label} to the ${document.label}'s customer.`;
  if (onLine && (bill.lines.kind !== 'relation' || decl.rules))
    return `${billedLines.label} says a customer for each line, so each line is billed at its amount or a share of it. Take off ${bill.lines.kind === 'relation' ? 'the rules of this button' : 'the billing by what was taken'}, or choose the customer of ${source.label}.`;
  // Said by a name of its own, so that whoever admits a change sees it.
  if (
    !!onLine !==
    (bill.lines.kind === 'relation' && bill.lines.eachCustomer === true)
  )
    return `Choose again who is billed for ${source.label}: the customer of the record, or one of each line.`;
  if (onLine && decl.readyStateIds?.length)
    return `${source.label} has a customer on each line, so it cannot stand in the list of what is ready to bill, which names one customer.`;
  if ('fieldId' in bill.currency) {
    const currency = fieldOn(source.entityId, bill.currency.fieldId);
    if (!currency || readOnlyComputed(def).has(currency.fieldId))
      return `Choose a stored currency field of ${source.label}.`;
  }
  // RATED-SOURCES-2: one billing path per record type, in either order of
  // declaration (`collectProblem` refuses a collect of a billed type).
  const collected = documentGenerationsOf(def).find(
    (g) =>
      g.target.kind === 'collect' &&
      g.target.sources.some((src) => src.entityId === source.entityId),
  );
  if (collected)
    return `${source.label} is collected by ${collected.label} already; bill it one way.`;
  if (bill.lines.kind === 'time')
    return timeProblem(def, decl, bill, bill.lines, source, issue);
  if (bill.earned.kind === 'worked')
    return 'Only clocked time is earned on the day it was worked.';
  const billed = bill.lines;
  const lines = lineTable(def, source.entityId, billed.relationId);
  if (!lines) return `Choose a line table of ${source.label} to bill.`;
  // BILL-TAKEN-1: one billing way per line table, in either order: a line
  // billed whole and by what it took would be billed twice.
  const otherWay = documentGenerationsOf(def).find(
    (g) =>
      g.operationId !== decl.operationId &&
      g.target.kind === 'bill' &&
      g.target.lines.kind !== 'time' &&
      g.target.lines.relationId === billed.relationId &&
      (g.target.lines.kind === 'taken' || bill.lines.kind === 'taken'),
  );
  if (otherWay)
    return `${lines.label} is billed by ${otherWay.label} already; bill it one way.`;
  if ((bill.lines.kind === 'taken') !== (bill.earned.kind === 'taken'))
    return `${decl.label}: a line billed by what it took is earned on the day it was taken, and only such a line is.`;
  // A stored amount of the line, in the currency the bill is in.
  // Null: the field is no such amount.
  const amountIn = (
    fieldId: string,
    /** Compared, never billed: in any currency, told apart at each press. */
    comparedOnly = false,
  ): Field | string | null => {
    const amount = fieldOn(lines.entityId, fieldId);
    const kind = amount?.fieldType.kind;
    const currency = amount && lineAmountCurrency(def, amount);
    if (
      !amount ||
      readOnlyComputed(def).has(amount.fieldId) ||
      (kind !== 'moneyFieldType' && kind !== 'exactDecimalFieldType') ||
      !currency
    )
      return null;
    if (comparedOnly) return amount;
    // Fix round 1: a fixed-currency amount bills only in that fixed code; a
    // stored currency field could name another and mislabel every cent.
    if (
      currency.kind === 'fixed' &&
      (!('code' in bill.currency) ||
        currency.currencyCode !== bill.currency.code)
    )
      return `${amount.label} is in ${currency.currencyCode}; bill it in ${currency.currencyCode}.`;
    if (
      currency.kind === 'stored' &&
      (!('fieldId' in bill.currency) ||
        currency.fieldId !== bill.currency.fieldId)
    )
      return `${amount.label} keeps its currency in another field; bill it in that currency.`;
    return amount;
  };
  if (bill.lines.kind === 'relation') {
    // A11: a stored amount of the line, in cents at most.
    const amount = amountIn(bill.lines.amountFieldId);
    if (!amount)
      return `Choose an amount of ${lines.label} to bill: a stored amount in a currency.`;
    if (typeof amount === 'string') return amount;
    if ('scale' in amount.fieldType && amount.fieldType.scale > 2)
      return `${amount.label} keeps more than 2 decimals; invoices hold cents.`;
    if (bill.lines.share) {
      const { share, copy } = bill.lines;
      if ((copy ?? []).some((m) => priceOperands.has(m.to)))
        return `${document.label} works out its own amounts, so a share of a line cannot be billed on it.`;
      if (
        lineStockBindings(def).some(
          ({ binding }) => binding.host.lines === billed.relationId,
        )
      )
        return `${lines.label} takes from stock, so it is billed whole or by what was taken, not in shares.`;
      if (share.depositFieldId !== undefined) {
        const deposit = amountIn(share.depositFieldId);
        if (typeof deposit === 'string') return deposit;
        if (
          !deposit ||
          deposit.fieldId === amount.fieldId ||
          ('scale' in deposit.fieldType && deposit.fieldType.scale > 2)
        )
          return `Choose another amount of ${lines.label}, in cents, for the agreed deposit.`;
      }
    }
  } else {
    const taken = takenProblem(def, bill.lines, source, lines);
    if (taken) return taken;
    const price = amountIn(bill.lines.priceFieldId);
    if (!price)
      return `Choose a price of ${lines.label}: a stored amount in a currency.`;
    if (typeof price === 'string') return price;
    // BILL-TAKEN-1: ten taken at an amount for all ten would be billed ten
    // times over.
    const quantity = lineStockBindings(def).find(
      (b) => b.binding.host.lines === billed.relationId,
    )?.binding.host.quantity;
    const derived = (
      (
        def as Def & {
          derivedDecimals?: readonly (Parameters<
            typeof fieldsBehind
          >[0][number] & { readonly entityId: string })[];
        }
      ).derivedDecimals ?? []
    ).filter((d) => d.entityId === lines.entityId);
    if (
      quantity !== undefined &&
      fieldsBehind(derived, price.fieldId).includes(quantity)
    )
      return `${price.label} is worked out from the line's quantity; choose the price of one unit.`;
    if (bill.lines.totalFieldId !== undefined) {
      const total = amountIn(bill.lines.totalFieldId, true);
      if (!total || typeof total === 'string')
        return `Choose a total of ${lines.label} to compare with: a stored amount in a currency.`;
      if (total.fieldId === price.fieldId)
        return `Choose a price and a total of ${lines.label} that are two fields.`;
    }
  }
  // A2 / X1: the posting role, per line.
  const roleFieldId = item.posting?.counterRole.lineRoleFieldId;
  const allowed = new Set<string>(
    item.posting?.counterRole.allowedRoleIds ?? [],
  );
  const role = billed.role;
  if (roleFieldId !== undefined) {
    if (!role)
      return `${document.label} lines choose their account; choose a posting role for each billed line.`;
    if ('roleId' in role) {
      if (!allowed.has(role.roleId))
        return `Choose a posting role ${document.label} allows.`;
    } else {
      const choice = fieldOn(lines.entityId, role.fieldId);
      if (!choice || choice.fieldType.kind !== 'enumFieldType')
        return `Choose a choice field of ${lines.label} for the posting role.`;
      const options: string[] = choice.fieldType.options.map((o) => o.optionId);
      const mapped = new Set<string>();
      for (const entry of role.map) {
        if (!options.includes(entry.optionId) || mapped.has(entry.optionId))
          return `Map each choice of ${choice.label} once.`;
        if (!allowed.has(entry.roleId))
          return `Choose a posting role ${document.label} allows.`;
        mapped.add(entry.optionId);
      }
      const unmapped = choice.fieldType.options.find(
        (o) => !mapped.has(o.optionId),
      );
      if (unmapped)
        return `Map ${unmapped.label} of ${choice.label} to a posting role.`;
    }
  } else if (role)
    return `${document.label} has one account for every line; a posting role cannot be chosen per line.`;
  // X1: the tax code, on a taxed invoice only.
  const code = billed.taxCode;
  if (issue.tax) {
    if (code && 'code' in code && !TAX_CODE_PATTERN.test(code.code))
      return 'Choose a tax code from the catalog.';
    if (code && 'fieldId' in code) {
      const field =
        fieldOn(lines.entityId, code.fieldId) ??
        fieldOn(source.entityId, code.fieldId);
      if (!field || field.fieldType.kind !== 'textFieldType')
        return `Choose a text field of ${source.label} or its lines for the tax code.`;
    }
    // SALES-TAX-T4A: the company's rules answer for a kind of line.
    if (code && 'kind' in code && (!issue.tax.rules || !isTaxKind(code.kind)))
      return issue.tax.rules
        ? 'Name the kind of line in a few words.'
        : `${document.label} does not work with tax rules; name a tax code instead of a kind of line.`;
  } else if (code)
    return `${document.label} is not taxed; leave the tax code out.`;
  // A1: the earned day.
  if (bill.earned.kind === 'field') {
    const day =
      fieldOn(lines.entityId, bill.earned.fieldId) ??
      fieldOn(source.entityId, bill.earned.fieldId);
    if (!day || day.fieldType.kind !== 'dateFieldType')
      return `Choose a date of ${source.label} or its lines for the day a line is earned.`;
  }
  // A3, N4: extra fenced header fields.
  for (const fieldId of bill.fenceFieldIds ?? [])
    if (!fieldOn(source.entityId, fieldId) && !linkOn(source.entityId, fieldId))
      return `Choose fields of ${source.label} itself to hold a billed line.`;
  // N5: hold states.
  if (bill.draftNameFieldId !== undefined)
    return 'The name of a new draft is worked out from the design, never chosen.';
  if (bill.holdStateIds) {
    const states = statesOf(def, source.entityId);
    if (bill.holdStateIds.some((s) => !states.has(s)))
      return `Choose states of ${source.label} a billed line stays on its invoice in.`;
  }
  // A11: copied cells are plain cells of the invoice line.
  const docLineEntity = docLines.entityId;
  const docLineLabel =
    def.entities.find((e) => e.entityId === docLineEntity)?.label ??
    docLineEntity;
  const written = new Set<string>([
    docLines.amountFieldId,
    ...(roleFieldId ? [roleFieldId] : []),
    ...(issue.tax?.lineTaxCodeFieldId ? [issue.tax.lineTaxCodeFieldId] : []),
    // SALES-TAX-T4A: a kind may be copied from the billed line, unless the
    // button names one itself; a reason is a person's own, never a copy.
    ...(issue.tax?.rules
      ? [
          issue.tax.rules.lineReasonFieldId,
          ...(billed.taxCode && 'kind' in billed.taxCode
            ? [issue.tax.rules.lineKindFieldId]
            : []),
        ]
      : []),
    docgenLineNumberFieldId(docLineEntity),
  ]);
  const calculated = serverWritten(def);
  const totals = new Set<string>();
  for (const total of (
    def as Def & {
      derivedDecimals?: readonly {
        fieldId: string;
        entityId?: string;
        inputs?: readonly unknown[];
      }[];
    }
  ).derivedDecimals ?? []) {
    // PRICED-SUPPLY-1: the press computes a priced line's own values.
    if (priceOperands.size && total.entityId === docLineEntity) continue;
    for (const input of JSON.stringify(total).match(
      /"[a-z][a-z0-9.]*:field\.[a-z0-9_.-]+"/gu,
    ) ?? [])
      totals.add(input.slice(1, -1));
  }
  const seen = new Set<string>();
  for (const pair of billed.copy ?? []) {
    const from = fieldOn(lines.entityId, pair.from);
    const to = fieldOn(docLineEntity, pair.to);
    if (!from || readOnlyComputed(def).has(pair.from))
      return `Choose a stored field of ${lines.label} to copy.`;
    if (!to) return `Choose a field of ${docLineLabel} to copy into.`;
    if (
      seen.has(pair.to) ||
      written.has(pair.to) ||
      calculated.has(pair.to) ||
      totals.has(pair.to)
    )
      return `${to.label} is calculated on the invoice; it cannot be copied.`;
    seen.add(pair.to);
    const problem = copyProblem(from, to);
    if (problem) return problem;
    if (
      !priceOperands.has(pair.to) &&
      (amountCurrency(def, from) || amountCurrency(def, to))
    )
      return `${to.label} is calculated on the invoice; it cannot be copied.`;
  }
  const says = bill.lines.kind === 'relation' ? bill.lines.words : undefined;
  if (says) {
    const problem = lineWordsProblem(def, says, lines, {
      entityId: docLineEntity,
      label: docLineLabel,
      taken: new Set([...written, ...calculated, ...totals, ...seen]),
    });
    if (problem) return problem;
    seen.add(says.toFieldId);
  }
  // EVERY-LINKED-1: the text that says which share the bill line charges.
  if (bill.lines.kind === 'relation' && bill.lines.share) {
    const into = fieldOn(docLineEntity, bill.lines.share.describeFieldId);
    if (into?.fieldType.kind !== 'textFieldType')
      return `Choose a text field of ${docLineLabel} to say which share is billed.`;
    if (
      seen.has(into.fieldId) ||
      written.has(into.fieldId) ||
      calculated.has(into.fieldId) ||
      totals.has(into.fieldId)
    )
      return `${into.label} is filled another way on the invoice; choose another text field.`;
    if ((into.fieldType.maximumLength ?? 0) < SHARE_TEXT_LENGTH)
      return `${into.label} holds fewer than ${String(SHARE_TEXT_LENGTH)} characters, too few to say which share is billed.`;
    seen.add(into.fieldId);
  }
  // BILL-TAKEN-1: the text that says what was taken, on which slip.
  if (bill.lines.kind === 'taken' && bill.lines.describeFieldId !== undefined) {
    const into = fieldOn(docLineEntity, bill.lines.describeFieldId);
    if (into?.fieldType.kind !== 'textFieldType')
      return `Choose a text field of ${docLineLabel} to say what was taken.`;
    if (
      seen.has(into.fieldId) ||
      written.has(into.fieldId) ||
      calculated.has(into.fieldId) ||
      totals.has(into.fieldId)
    )
      return `${into.label} is filled another way on the invoice; choose another text field.`;
    seen.add(into.fieldId);
  }
  // BILL-TAKEN-1: a taken bill never reaches a priced document (refused above).
  const pricedProblem =
    bill.lines.kind === 'relation'
      ? pricedBillProblem(def, {
          documentLabel: document.label,
          documentLineEntityId: docLineEntity,
          documentAmountFieldId: docLines.amountFieldId,
          documentCurrencyFieldId: item.currencyFieldId,
          sourceLineEntityId: lines.entityId,
          sourceLinesLabel: lines.label,
          sourceAmountFieldId: bill.lines.amountFieldId,
          currency: bill.currency,
          copy: bill.lines.copy ?? [],
          currencyOf: (field) => lineAmountCurrency(def, field),
        })
      : undefined;
  if (pricedProblem) return pricedProblem;
  // Nothing else the drafted invoice cannot fill may be required.
  const headerWritten = new Set<string>([
    item.currencyFieldId,
    item.stateFieldId,
    ...calculated,
  ]);
  const required = def.fields.find(
    (f) =>
      isActive(f) &&
      mustBeGiven(f) &&
      ((f.entity.targetId === item.entityId && !headerWritten.has(f.fieldId)) ||
        (f.entity.targetId === docLineEntity &&
          !written.has(f.fieldId) &&
          !seen.has(f.fieldId) &&
          !calculated.has(f.fieldId))),
  );
  if (required)
    return `${required.label} is required on ${document.label}; billed lines cannot fill it.`;
  const requiredLink = def.relations.find(
    (r) =>
      isActive(r) &&
      mustBeGiven(r) &&
      ((r.sourceEntity.targetId === item.entityId &&
        r.relationId !== item.counterpartyRelationId) ||
        (r.sourceEntity.targetId === docLineEntity &&
          r.relationId !== docLines.relationId)),
  );
  if (requiredLink)
    return `${document.label} requires a link billed lines cannot fill.`;
  // A2: one bill generation per (line table, invoice type).
  const twins = documentGenerationsOf(def).filter(
    (g) =>
      g.operationId !== decl.operationId &&
      g.target.kind === 'bill' &&
      g.target.lines.kind === 'relation' &&
      g.target.lines.relationId === billed.relationId &&
      g.target.documentEntityId === bill.documentEntityId,
  );
  if (twins.length > 0)
    return `${lines.label} already bills onto ${document.label} through ${twins[0]!.label}; give its lines a choice for the posting role instead.`;
  return null;
}

/** What one credit button reads and writes, resolved from the declarations. */
export interface ReturnCreditTerms {
  readonly credit: OpenItemTypeBinding & {
    readonly credits: NonNullable<OpenItemTypeBinding['credits']>;
    readonly lines: NonNullable<OpenItemTypeBinding['lines']>;
  };
  readonly stock: LineStockBinding;
}

/**
 * RETURN-CREDIT-1: the credit note type and the Take one `credit` target
 * joins, or the sentence that says why it cannot: a button of the record must
 * bill those lines onto the invoice the credit names.
 */
export function returnCreditTerms(
  items: Iterable<OpenItemTypeBinding>,
  take: LineStockBinding | undefined,
  target: Pick<DocumentGenerationCreditTarget, 'documentEntityId'>,
  sourceEntityId: string,
  generations: readonly Pick<
    DocumentGenerationDeclaration,
    'sourceEntityId' | 'target'
  >[],
): ReturnCreditTerms | string {
  if (!take || take.host.entity !== sourceEntityId || !take.return.sendAgain)
    return 'Choose a record whose lines take stock and can come back in part.';
  const credit = [...items].find((i) => i.entityId === target.documentEntityId);
  if (!credit?.credits || !credit.lines || credit.scale < 2)
    return 'Choose a credit note whose lines each name the invoice line they take back.';
  const invoice = credit.credits.invoice.entityId;
  if (
    !generations.some(
      (g) =>
        g.sourceEntityId === sourceEntityId &&
        g.target.kind === 'bill' &&
        // Billed as ordered, or by what its slips took (BILL-TAKEN-1).
        (g.target.lines.kind === 'relation' ||
          g.target.lines.kind === 'taken') &&
        g.target.lines.relationId === take.host.lines &&
        g.target.documentEntityId === invoice,
    )
  )
    return 'These lines are not billed by a button onto the invoice this credit takes back.';
  return { credit: credit as ReturnCreditTerms['credit'], stock: take };
}

function creditProblem(
  def: Def,
  decl: DocumentGenerationDeclaration,
  target: DocumentGenerationCreditTarget,
  source: DocumentGenerationHolder,
): string | null {
  const bound = bindOpenItems(def);
  const take = def.operations.find(
    (o) => o.operationId === target.takeOperationId && isActive(o),
  ) as { readonly lineStock?: LineStockBinding } | undefined;
  const terms = returnCreditTerms(
    bound.status === 'bound'
      ? [...bound.binding.operations.values()].flatMap((b) =>
          isOpenItemIssue(b) ? [b.item] : [],
        )
      : [],
    take?.lineStock,
    target,
    source.entityId,
    documentGenerationsOf(def),
  );
  if (typeof terms === 'string') return terms;
  const { credit, stock } = terms;
  const label = (id: string) =>
    def.entities.find((e) => e.entityId === id)?.label ?? id;
  const document = { entityId: credit.entityId, label: label(credit.entityId) };
  const lines = {
    entityId: credit.lines.entityId,
    label: label(credit.lines.entityId),
  };
  const calculated = serverWritten(def);
  const typed = (fieldId: string, kind: Field['fieldType']['kind']) =>
    def.fields.find(
      (f) =>
        f.fieldId === fieldId &&
        f.entity.targetId === lines.entityId &&
        f.fieldType.kind === kind &&
        isActive(f) &&
        !calculated.has(fieldId),
    );
  const ordered = def.fields.find((f) => f.fieldId === stock.host.quantity);
  const decimals = (field: Field) =>
    'scale' in field.fieldType ? field.fieldType.scale : 0;
  const quantity = typed(target.quantityFieldId, 'exactDecimalFieldType');
  if (
    !quantity ||
    mustBeGiven(quantity) ||
    quantity.fieldId === credit.lines.amountFieldId ||
    amountCurrency(def, quantity) ||
    !ordered ||
    decimals(quantity) < decimals(ordered)
  )
    return `Choose an optional number of ${lines.label} for how many came back, with the decimals of the ordered quantity.`;
  if (
    target.describeFieldId !== undefined &&
    !typed(target.describeFieldId, 'textFieldType')
  )
    return `Choose a text of ${lines.label} that says what came back.`;
  // The press fills these; a person fills nothing before the draft exists.
  for (const [holder, filled] of [
    [
      document,
      [
        credit.currencyFieldId,
        `${credit.entityId.replace(':entity.', ':field.')}_name`,
        credit.counterpartyRelationId,
        credit.credits.invoiceRelationId,
      ],
    ],
    [
      lines,
      [
        credit.lines.amountFieldId,
        credit.lines.relationId,
        credit.credits.lineRelationId,
        docgenLineNumberFieldId(lines.entityId),
        ...(target.describeFieldId ? [target.describeFieldId] : []),
      ],
    ],
  ] as const) {
    const problem = unfilledProblem(def, holder, new Set(filled), new Set());
    if (problem) return problem;
  }
  const twin = documentGenerationsOf(def).find(
    (g) =>
      g.operationId !== decl.operationId &&
      g.target.kind === 'credit' &&
      g.target.takeOperationId === target.takeOperationId &&
      g.target.documentEntityId === target.documentEntityId,
  );
  return twin
    ? `${twin.label} already drafts a ${document.label} for what came back.`
    : null;
}

/**
 * CREDIT-AHEAD-1: the credit note type of one `unusedTime` target, or the
 * sentence that says why it cannot give time back: a price rule of the record
 * must promise it, on the invoice the credit names.
 */
export function unusedTimeCreditOf(
  items: Iterable<OpenItemTypeBinding>,
  target: Pick<DocumentGenerationUnusedTimeTarget, 'documentEntityId' | 'kind'>,
  /** The invoice types onto which rules of the record that give time back draft. */
  promised: ReadonlySet<string>,
): ReturnCreditTerms['credit'] | string {
  const credit = [...items].find((i) => i.entityId === target.documentEntityId);
  if (!credit?.credits || !credit.lines || credit.scale < 2)
    return 'Choose a credit note whose lines each name the invoice line they take back.';
  if (!promised.has(credit.credits.invoice.entityId))
    return target.kind === 'correctedTime'
      ? 'No button of this record bills its clocked time onto that invoice.'
      : 'No price rule of this record bills time ahead onto that invoice and gives back what was not used.';
  return credit as ReturnCreditTerms['credit'];
}

/** Why a price rule that gives time back is refused by itself. */
export const UNUSED_TIME_NEEDS_BUTTON =
  'A price rule that gives back time that was not used needs the button that drafts that credit note on the same record.';

/** The invoice types onto which price rules of one record type draft time
 * billed in advance whose unused part they give back. */
export function unusedTimeInvoices(
  plans: readonly {
    readonly bindings?:
      | {
          readonly evidenceQueryId: string;
          readonly drafts?: { readonly documentEntityId: string } | undefined;
        }
      | undefined;
  }[],
  sourceOf: (queryId: string) => string | undefined,
  entityId: string,
): ReadonlySet<string> {
  return new Set(
    plans.flatMap((plan) =>
      mayGiveTimeBack(plan) &&
      plan.bindings?.drafts &&
      sourceOf(plan.bindings.evidenceQueryId) === entityId
        ? [plan.bindings.drafts.documentEntityId]
        : [],
    ),
  );
}

/** CLOCK-FIX-1: the invoice types one record type bills its clocked time onto. */
export function timeInvoices(
  generations: readonly DocumentGenerationDeclaration[],
  entityId: string,
): ReadonlySet<string> {
  return new Set(
    generations.flatMap(({ sourceEntityId, target }) =>
      sourceEntityId === entityId &&
      target.kind === 'bill' &&
      target.lines.kind === 'time'
        ? [target.documentEntityId]
        : [],
    ),
  );
}

function unusedTimeProblem(
  def: Def,
  decl: DocumentGenerationDeclaration,
  target: DocumentGenerationUnusedTimeTarget,
  source: DocumentGenerationHolder,
): string | null {
  const bound = bindOpenItems(def);
  const credit = unusedTimeCreditOf(
    bound.status === 'bound'
      ? [...bound.binding.operations.values()].flatMap((b) =>
          isOpenItemIssue(b) ? [b.item] : [],
        )
      : [],
    target,
    decl.target.kind === 'correctedTime'
      ? timeInvoices(documentGenerationsOf(def), source.entityId)
      : unusedTimeInvoices(
          def.billingPlans ?? [],
          (queryId) =>
            def.queries.find((q) => q.queryId === queryId)?.sourceEntity
              .targetId,
          source.entityId,
        ),
  );
  if (typeof credit === 'string') return credit;
  const holder = (entityId: string) => ({
    entityId,
    label: def.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  });
  const document = holder(credit.entityId);
  const lines = holder(credit.lines.entityId);
  if (
    target.describeFieldId !== undefined &&
    !def.fields.some(
      (f) =>
        f.fieldId === target.describeFieldId &&
        f.entity.targetId === lines.entityId &&
        f.fieldType.kind === 'textFieldType' &&
        isActive(f) &&
        !serverWritten(def).has(f.fieldId),
    )
  )
    return `Choose a text of ${lines.label} that says what the credit is for.`;
  const problem =
    unfilledProblem(
      def,
      document,
      new Set([
        credit.currencyFieldId,
        `${credit.entityId.replace(':entity.', ':field.')}_name`,
        credit.counterpartyRelationId,
        credit.credits.invoiceRelationId,
      ]),
      new Set(),
    ) ??
    unfilledProblem(
      def,
      lines,
      new Set([
        credit.lines.amountFieldId,
        credit.lines.relationId,
        credit.credits.lineRelationId,
        docgenLineNumberFieldId(lines.entityId),
        ...(target.describeFieldId ? [target.describeFieldId] : []),
      ]),
      new Set(),
    );
  if (problem) return problem;
  const twin = documentGenerationsOf(def).find(
    (g) =>
      g.operationId !== decl.operationId &&
      g.sourceEntityId === decl.sourceEntityId &&
      g.target.kind === target.kind &&
      g.target.documentEntityId === target.documentEntityId,
  );
  return twin
    ? `${twin.label} already drafts a ${document.label} for ${target.kind === 'correctedTime' ? 'corrected time' : 'time not used'}.`
    : null;
}

/**
 * BILL-TAKEN-1: why a `taken` line source cannot bind, or null: the Take it
 * names is live and takes this source's own lines, counted in the stock's
 * unit. A line entered in another unit is refused: its price may be per that
 * unit, and a price per box times pieces would be a silent wrong amount.
 */
function takenProblem(
  def: Def,
  taken: DocumentGenerationTakenLines,
  source: DocumentGenerationHolder,
  lines: DocumentGenerationHolder,
): string | null {
  const binding = lineStockBindings(def).find(
    (b) => b.operationId === taken.takeOperationId,
  )?.binding;
  if (
    !binding ||
    binding.host.entity !== source.entityId ||
    binding.host.lineEntity !== lines.entityId ||
    binding.host.lines !== taken.relationId
  )
    return `${lines.label} does not take from stock; choose lines that do.`;
  if (
    quantityEntries(def).some(
      (entry) =>
        entry.entityId === lines.entityId &&
        entry.fieldId === binding.host.quantity,
    )
  )
    return `${lines.label} can be entered in another unit than its stock, so its price may be for that unit; bill it another way.`;
  return null;
}

/**
 * INVOICE-WORDS-1: why a line cannot say what is billed this way, or null.
 * Every field is a text field a page may show: an amount, a cost or a pay rate
 * is a number, so no choice reaches one.
 */
function lineWordsProblem(
  def: Def,
  words: DocumentGenerationLineWords,
  billed: DocumentGenerationHolder,
  line: DocumentGenerationHolder & { readonly taken: ReadonlySet<string> },
): string | null {
  const text = (entityId: string, fieldId: string) =>
    def.fields.find(
      (f) =>
        f.fieldId === fieldId &&
        f.entity.targetId === entityId &&
        isActive(f) &&
        f.fieldType.kind === 'textFieldType' &&
        (f.classification === 'public' || f.classification === 'internal'),
    );
  const into = text(line.entityId, words.toFieldId);
  if (!into) return `Choose a text field of ${line.label} for the words.`;
  if (line.taken.has(words.toFieldId))
    return `${into.label} is filled another way on the invoice; choose another text field for the words.`;
  if (words.ownFieldId === undefined && !words.link)
    return `Choose what the words on ${line.label} are taken from.`;
  if (
    words.ownFieldId !== undefined &&
    !text(billed.entityId, words.ownFieldId)
  )
    return `Choose a text field of ${billed.label} for the words.`;
  if (words.link) {
    const { relationId, nameFieldId, codeFieldId } = words.link;
    const link = def.relations.find(
      (r) =>
        r.relationId === relationId &&
        r.sourceEntity.targetId === billed.entityId &&
        r.ownership === 'reference' &&
        isActive(r),
    );
    if (!link) return `Choose a link of ${billed.label} for the words.`;
    const linked = link.targetEntity.targetId;
    if (
      !text(linked, nameFieldId) ||
      (codeFieldId !== undefined &&
        (codeFieldId === nameFieldId || !text(linked, codeFieldId)))
    )
      return `Choose the name of what ${billed.label} links to for the words.`;
  }
  return null;
}

/**
 * HOURS-TO-BILL-1: the refusal of one bill of clocked time, in a plain
 * sentence; null when it binds. The caller has checked the invoice type, the
 * customer link and the currency. The selling rate is a stored number of the
 * record, of a record it links to, or of one row of an owner-built table; a
 * pay rate lives in none of them, so no choice can reach one.
 */
function timeProblem(
  def: Def,
  decl: DocumentGenerationDeclaration,
  bill: DocumentGenerationBillTarget,
  time: DocumentGenerationTimeLines,
  source: DocumentGenerationHolder,
  issue: Extract<OpenItemOperationBinding, { item: unknown }> & {
    readonly tax?:
      { readonly lineTaxCodeFieldId?: string | undefined } | undefined;
  },
): string | null {
  const item = issue.item as OpenItemTypeBinding;
  const document = def.entities.find((e) => e.entityId === item.entityId)!;
  const computed = readOnlyComputed(def);
  const stored = (entityId: string, fieldId: string) =>
    def.fields.find(
      (f) =>
        f.fieldId === fieldId &&
        f.entity.targetId === entityId &&
        isActive(f) &&
        !computed.has(f.fieldId),
    );
  const linkOn = (entityId: string, relationId: string) =>
    def.relations.find(
      (r) =>
        r.relationId === relationId &&
        r.sourceEntity.targetId === entityId &&
        r.ownership === 'reference' &&
        isActive(r),
    );
  if (
    !jobTimeEntities(def).has(source.entityId) ||
    !def.queries.some(
      (q) =>
        isTimeEntriesRead(q) &&
        q.sourceEntity.targetId === source.entityId &&
        isActive(q),
    )
  )
    return `Add time entries to ${source.label} before billing its time.`;
  if (bill.earned.kind !== 'worked')
    return 'Clocked time is earned on the day it was worked.';
  // The selling rate, and its currency.
  const rate = time.rate;
  let holder = source.entityId;
  if (rate.kind === 'linked') {
    const link = linkOn(source.entityId, rate.relationId);
    if (!link)
      return `Choose a link of ${source.label} to the record that holds the rate.`;
    holder = link.targetEntity.targetId;
  } else if (rate.kind === 'lookup') {
    const table = def.entities.find((e) => e.entityId === rate.tableEntityId);
    if (
      !table ||
      !isActive(table) ||
      !/:entity\.custom_/u.test(rate.tableEntityId) ||
      rate.tableEntityId === source.entityId ||
      rate.tableEntityId === item.entityId ||
      def.relations.some(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          r.sourceEntity.targetId === rate.tableEntityId &&
          isActive(r),
      )
    )
      return `Choose a record type you built as the rate table of ${source.label}.`;
    holder = table.entityId;
    if (rate.personRelationId !== undefined) {
      const person = linkOn(table.entityId, rate.personRelationId);
      // A time entry carries the record the person's sign-in is linked to, so
      // a link to any other type would match nobody.
      const worker = def.entities.find(
        (e) => e.entityId === person?.targetEntity.targetId,
      );
      if (
        !worker ||
        !('accountLinkTarget' in worker && worker.accountLinkTarget)
      )
        return `Choose the link of ${table.label} to the person whose time it prices.`;
    }
    const seen = new Set<string>([rate.personRelationId ?? '']);
    for (const pair of rate.match ?? []) {
      if (seen.has(pair.tableKey))
        return `${table.label} is matched on one field twice; name it once.`;
      seen.add(pair.tableKey);
      const kindOf = (entityId: string, key: string) => {
        const link = linkOn(entityId, key);
        if (link) return `link:${link.targetEntity.targetId}`;
        const field = stored(entityId, key);
        return field?.fieldType.kind === 'textFieldType' ? 'text' : undefined;
      };
      const a = kindOf(table.entityId, pair.tableKey);
      const b = kindOf(source.entityId, pair.recordKey);
      if (!a) return `Choose a text or link of ${table.label} to match on.`;
      if (!b) return `Choose a text or link of ${source.label} to match on.`;
      if (a !== b)
        return `${table.label} and ${source.label} are matched on values of different kinds.`;
    }
  }
  const value = stored(
    holder,
    rate.kind === 'lookup' ? rate.valueFieldId : rate.fieldId,
  );
  if (
    value?.fieldType.kind !== 'exactDecimalFieldType' &&
    value?.fieldType.kind !== 'integerFieldType' &&
    value?.fieldType.kind !== 'moneyFieldType'
  )
    return `Choose a stored number or amount for the rate an hour of ${source.label} time is sold at.`;
  const currency = lineAmountCurrency(def, value);
  if (currency?.kind === 'fixed') {
    if (
      !('code' in bill.currency) ||
      bill.currency.code !== currency.currencyCode
    )
      return `${value.label} is in ${currency.currencyCode}; bill it in ${currency.currencyCode}.`;
  } else if (
    currency?.kind === 'stored' &&
    (holder !== source.entityId ||
      !('fieldId' in bill.currency) ||
      bill.currency.fieldId !== currency.fieldId)
  )
    return `${value.label} keeps its currency in another field; bill it in that currency, or keep the rate a plain number.`;
  // Approved time: states of the record it does not start in.
  const machine = def.stateMachines.find(
    (m) => m.entity.targetId === source.entityId && isActive(m),
  );
  const states = statesOf(def, source.entityId);
  if (time.approvedStateIds?.some((s) => !states.has(s)))
    return `Choose states of ${source.label} in which its time is approved.`;
  if (machine && time.approvedStateIds?.includes(machine.initialState.targetId))
    return `A new ${source.label} starts in one of these states, so nobody approved its time; choose states it is moved into.`;
  if (
    [...(decl.gateStateIds ?? []), ...(bill.holdStateIds ?? [])].some(
      (s) => !states.has(s),
    )
  )
    return `Choose states of ${source.label} a billed line stays on its invoice in.`;
  // A drafted line may not wait in a state its time is not approved in.
  const approvedIn = time.approvedStateIds;
  if (
    approvedIn &&
    (!bill.holdStateIds?.length ||
      bill.holdStateIds.some((s) => !approvedIn.includes(s)))
  )
    return `Only approved time is billed, so a line stays on its invoice only while ${source.label} is in a state its time is approved in.`;
  // What the line says, its account and its tax code.
  const docLines = item.lines!;
  const roleFieldId = item.posting?.counterRole.lineRoleFieldId;
  const describe = stored(docLines.entityId, time.describeFieldId);
  if (
    describe?.fieldType.kind !== 'textFieldType' ||
    describe.fieldId === roleFieldId ||
    describe.fieldId === item.posting?.counterRole.lineAccountFieldId ||
    taxLineFieldIds(issue.tax).includes(describe.fieldId) ||
    serverWritten(def).has(describe.fieldId)
  )
    return `Choose a text field of the ${document.label} lines that says the time billed.`;
  if (describe.fieldType.maximumLength < TIME_LINE_TEXT_MINIMUM)
    return `${describe.label} holds ${String(describe.fieldType.maximumLength)} characters; the time billed needs ${String(TIME_LINE_TEXT_MINIMUM)}.`;
  if (roleFieldId !== undefined) {
    if (!time.role)
      return `${document.label} lines choose their account; choose a posting role for the time.`;
    if (
      !(item.posting?.counterRole.allowedRoleIds ?? []).includes(
        time.role.roleId as never,
      )
    )
      return `Choose a posting role ${document.label} allows.`;
  } else if (time.role)
    return `${document.label} has one account for every line; a posting role cannot be chosen per line.`;
  const code = time.taxCode;
  if (issue.tax) {
    if (code && 'code' in code && !TAX_CODE_PATTERN.test(code.code))
      return 'Choose a tax code from the catalog.';
    if (
      code &&
      'fieldId' in code &&
      stored(source.entityId, code.fieldId)?.fieldType.kind !== 'textFieldType'
    )
      return `Choose a text field of ${source.label} for the tax code.`;
  } else if (code)
    return `${document.label} is not taxed; leave the tax code out.`;
  for (const fieldId of bill.fenceFieldIds ?? [])
    if (!stored(source.entityId, fieldId) && !linkOn(source.entityId, fieldId))
      return `Choose fields of ${source.label} itself to hold a billed line.`;
  // Nothing else the drafted invoice cannot fill may be required.
  const filled = new Set<string>([
    item.currencyFieldId,
    item.stateFieldId,
    docLines.amountFieldId,
    describe.fieldId,
    docgenLineNumberFieldId(docLines.entityId),
    ...(roleFieldId ? [roleFieldId] : []),
    ...taxLineFieldIds(issue.tax),
    ...serverWritten(def),
  ]);
  const required = def.fields.find(
    (f) =>
      isActive(f) &&
      mustBeGiven(f) &&
      (f.entity.targetId === item.entityId ||
        f.entity.targetId === docLines.entityId) &&
      !filled.has(f.fieldId),
  );
  if (required)
    return `${required.label} is required on ${document.label}; billed time cannot fill it.`;
  if (
    def.relations.some(
      (r) =>
        isActive(r) &&
        mustBeGiven(r) &&
        ((r.sourceEntity.targetId === item.entityId &&
          r.relationId !== item.counterpartyRelationId) ||
          (r.sourceEntity.targetId === docLines.entityId &&
            r.relationId !== docLines.relationId)),
    )
  )
    return `${document.label} requires a link billed time cannot fill.`;
  const twin = documentGenerationsOf(def).find(
    (g) =>
      g.operationId !== decl.operationId &&
      g.sourceEntityId === source.entityId &&
      g.target.kind === 'bill' &&
      g.target.lines.kind === 'time',
  );
  return twin
    ? `The time of ${source.label} is billed by ${twin.label} already; bill it one way.`
    : null;
}

/**
 * N3: the digest of what a drafted line was billed under (role map, tax,
 * earned day, amount field, copied cells). A draft row with another digest is
 * stale; issued rows are never compared.
 */
export function billDeclarationDigest(
  bill: DocumentGenerationBillTarget,
): string {
  const { lines } = bill;
  if (lines.kind === 'time') return timeDeclarationDigest(bill);
  return createHash('sha256')
    .update(
      canonicalize({
        ...(lines.kind === 'relation'
          ? { amount: lines.amountFieldId }
          : {
              taken: lines.takeOperationId,
              price: lines.priceFieldId,
              describe: lines.describeFieldId ?? null,
            }),
        role: lines.role ?? null,
        taxCode: lines.taxCode ?? null,
        earned: bill.earned,
        copy: lines.copy ?? [],
        ...(lines.kind === 'relation' && lines.words && { words: lines.words }),
        ...(lines.kind === 'relation' && lines.share && { share: lines.share }),
      }),
    )
    .digest('hex');
}

/**
 * A3, N4: the source header cells every drafted line is fenced on, in a fixed
 * order: the customer link, the currency field (when stored), the company,
 * the earned day when it is a header date, the tax code when it is a header
 * field (fix round 1: a header tax code changed after billing must hold the
 * invoice), then the declared extras.
 */
/** TOGETHER-1: whether each line of the source says its own customer. */
export const customerOnLine = (
  relations: readonly {
    readonly relationId: string;
    readonly sourceEntityId: string;
  }[],
  bill: DocumentGenerationBillTarget,
): boolean => {
  const { lines, counterpartyRelationId } = bill;
  if (lines.kind !== 'relation') return false;
  const sourceOf = (id: string) =>
    relations.find(({ relationId }) => relationId === id)?.sourceEntityId;
  const line = sourceOf(lines.relationId);
  return line !== undefined && sourceOf(counterpartyRelationId) === line;
};

export function billFenceKeys(
  bill: DocumentGenerationBillTarget,
  earnedOnHeader: boolean,
  taxOnHeader: boolean,
): readonly string[] {
  const tax = bill.lines.taxCode;
  const keys = [
    bill.counterpartyRelationId,
    ...('fieldId' in bill.currency ? [bill.currency.fieldId] : []),
    '$company',
    ...(bill.earned.kind === 'field' && earnedOnHeader
      ? [bill.earned.fieldId]
      : []),
    ...(tax && 'fieldId' in tax && taxOnHeader ? [tax.fieldId] : []),
  ];
  for (const key of bill.fenceFieldIds ?? [])
    if (!keys.includes(key)) keys.push(key);
  return keys.slice(0, DOCGEN_HEADER_FENCE_CAP);
}

/**
 * BILLABLE-SOURCES-1: the refusal of one `collect` generation, in a plain
 * sentence; null when it binds. The source is the invoice type itself (the
 * press is on a draft invoice); each billable source names a record type the
 * press reads, its customer link, currency, billable states, earned day,
 * quantity and price. Customize apply and the compiler call this once.
 */
function collectProblem(
  def: Def,
  decl: DocumentGenerationDeclaration,
  collect: DocumentGenerationCollectTarget,
  invoice: DocumentGenerationHolder,
): string | null {
  const bound = bindOpenItems(def);
  const issue =
    bound.status === 'bound'
      ? [...bound.binding.operations.values()].find(
          (b) => isOpenItemIssue(b) && b.item.entityId === invoice.entityId,
        )
      : undefined;
  if (
    !isOpenItemIssue(issue) ||
    issue.item.direction !== 'receivable' ||
    issue.item.side !== 'debit' ||
    !issue.item.lines ||
    issue.item.scale < 2
  )
    return 'Put the collect button on an invoice type: a receivable with lines.';
  const item = issue.item;
  const docLines = item.lines!;
  // PRICED-SUPPLY-1: a collected amount is written as quantity x price; a
  // priced line type would store it without its rules.
  if (pricedLineEntities(def).has(docLines.entityId))
    return `${invoice.label}: ${PRICED_LINES_NOT_SUPPLIED}`;
  // The press only fills a draft: the gate, when given, is the draft state.
  if (decl.gateStateIds?.some((s) => s !== item.states.draft))
    return `${decl.label} only fills a draft ${invoice.label}.`;
  const fieldOn = (entityId: string, fieldId: string) =>
    def.fields.find(
      (f) =>
        (f.fieldId as string) === fieldId &&
        (f.entity.targetId as string) === entityId &&
        isActive(f),
    );
  const computed = readOnlyComputed(def);
  const stored = (entityId: string, fieldId: string) => {
    const field = fieldOn(entityId, fieldId);
    return field && !computed.has(field.fieldId) ? field : undefined;
  };
  const from = stored(invoice.entityId, collect.periodFromFieldId);
  const to = stored(invoice.entityId, collect.periodToFieldId);
  if (
    from?.fieldType.kind !== 'dateFieldType' ||
    to?.fieldType.kind !== 'dateFieldType' ||
    from.fieldId === to.fieldId
  )
    return `Choose two dates of ${invoice.label} for the period it collects.`;
  const party = def.relations.find(
    (r) => r.relationId === item.counterpartyRelationId,
  );
  const roleFieldId = item.posting?.counterRole.lineRoleFieldId;
  const allowed = new Set<string>(
    item.posting?.counterRole.allowedRoleIds ?? [],
  );
  const docLineEntity = docLines.entityId;
  const docLineLabel =
    def.entities.find((e) => e.entityId === docLineEntity)?.label ??
    docLineEntity;
  const written = new Set<string>([
    docLines.amountFieldId,
    ...(roleFieldId ? [roleFieldId] : []),
    ...(issue.tax?.lineTaxCodeFieldId ? [issue.tax.lineTaxCodeFieldId] : []),
    // SALES-TAX-T4A: a reason is a person's own, never a copy.
    ...(issue.tax?.rules ? [issue.tax.rules.lineReasonFieldId] : []),
    docgenLineNumberFieldId(docLineEntity),
  ]);
  const calculated = serverWritten(def);
  const copied = new Set<string>();
  const seenTypes = new Set<string>();
  const numeric = (field: Field | undefined) =>
    field?.fieldType.kind === 'exactDecimalFieldType' ||
    field?.fieldType.kind === 'moneyFieldType' ||
    field?.fieldType.kind === 'integerFieldType' ||
    field?.fieldType.kind === 'quantityFieldType';
  for (const src of collect.sources) {
    const entity = def.entities.find((e) => e.entityId === src.entityId);
    const isLine = def.relations.some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        r.sourceEntity.targetId === src.entityId &&
        isActive(r),
    );
    if (
      !entity ||
      !isActive(entity) ||
      !/:entity\.custom_/u.test(src.entityId) ||
      (entity as { companyOwnership?: string }).companyOwnership !==
        'entityOwned' ||
      isLine ||
      src.entityId === invoice.entityId
    )
      return 'Choose company-owned record types you built to collect.';
    if (seenTypes.has(src.entityId))
      return `${entity.label} is collected twice; name it once.`;
    seenTypes.add(src.entityId);
    const label = entity.label;
    // One billing path per record type: a record a rate plan or a Bill
    // button already bills would be billed twice (their supply keys differ,
    // so consume-once cannot see it).
    const rated = (
      (def as { billingPlans?: readonly { bindings?: unknown }[] })
        .billingPlans ?? []
    ).some((plan) => {
      const start = (
        plan.bindings as
          { agreedInterval?: { startFieldId?: string } } | undefined
      )?.agreedInterval?.startFieldId;
      return (
        start !== undefined &&
        def.fields.some(
          (f) => f.fieldId === start && f.entity.targetId === src.entityId,
        )
      );
    });
    if (rated)
      return `${label} is billed by a rate plan already; bill it one way.`;
    const billed = documentGenerationsOf(def).find(
      (g) => g.target.kind === 'bill' && g.sourceEntityId === src.entityId,
    );
    if (billed)
      return `${label} is billed by ${billed.label} already; bill it one way.`;
    const link = def.relations.find(
      (r) =>
        r.relationId === src.counterpartyRelationId &&
        r.sourceEntity.targetId === src.entityId &&
        r.ownership === 'reference' &&
        isActive(r),
    );
    if (!link || link.targetEntity.targetId !== party?.targetEntity.targetId)
      return `Choose a link of ${label} to the ${invoice.label}'s customer.`;
    if ('fieldId' in src.currency) {
      const currency = stored(src.entityId, src.currency.fieldId);
      if (!currency) return `Choose a stored currency field of ${label}.`;
    }
    const states = statesOf(def, src.entityId);
    if (src.billableStateIds.some((s) => !states.has(s)))
      return `Choose states of ${label} that make it billable.`;
    const earned = stored(src.entityId, src.earnedFieldId);
    if (earned?.fieldType.kind !== 'dateFieldType')
      return `Choose a date of ${label} for the day it is earned.`;
    // The quantity: a stored number, or the hours between two instants.
    if (src.quantity.kind === 'field') {
      const quantity = stored(src.entityId, src.quantity.fieldId);
      if (!numeric(quantity) || amountCurrency(def, quantity!))
        return `Choose a number of ${label} for the quantity billed.`;
    } else {
      const start = stored(src.entityId, src.quantity.startFieldId);
      const end = stored(src.entityId, src.quantity.endFieldId);
      const instant = (f: Field | undefined) =>
        f?.fieldType.kind === 'dateTimeFieldType' &&
        f.fieldType.timezoneSemantics === 'utcInstant';
      if (!instant(start) || !instant(end) || start!.fieldId === end!.fieldId)
        return `Choose a start and an end time of ${label} to measure the hours billed.`;
    }
    // The price: a number of the record, of the record it links to, or
    // (RATED-SOURCES-1) a calculation over the record's numbers and the
    // values of owner-table lookups. Each money operand is currency-checked.
    let priceFields: Field[];
    if (src.price.kind === 'calculated') {
      const read = calculatedPriceProblem(
        def,
        src,
        src.price,
        label,
        invoice.entityId,
      );
      if (typeof read === 'string') return read;
      priceFields = read;
    } else {
      let priceHolder = src.entityId;
      if (src.price.kind === 'linked') {
        const priced = def.relations.find(
          (r) =>
            r.relationId === (src.price as { relationId: string }).relationId &&
            r.sourceEntity.targetId === src.entityId &&
            r.ownership === 'reference' &&
            isActive(r),
        );
        if (!priced)
          return `Choose a link of ${label} to the record that holds its price.`;
        priceHolder = priced.targetEntity.targetId;
      }
      const price = stored(priceHolder, src.price.fieldId);
      if (!numeric(price) || price!.fieldType.kind === 'quantityFieldType')
        return `Choose a price of ${label}: a number or an amount.`;
      priceFields = [price!];
    }
    for (const price of priceFields) {
      const priceCurrency = lineAmountCurrency(def, price);
      const onRecord = price.entity.targetId === src.entityId;
      if (priceCurrency?.kind === 'fixed') {
        if (
          !('code' in src.currency) ||
          src.currency.code !== priceCurrency.currencyCode
        )
          return `${price.label} is in ${priceCurrency.currencyCode}; collect ${label} in ${priceCurrency.currencyCode}.`;
      } else if (priceCurrency?.kind === 'stored') {
        // A stored-currency price bills only in that same currency field
        // of the billed record itself.
        if (
          src.price.kind === 'linked' ||
          !onRecord ||
          !('fieldId' in src.currency) ||
          priceCurrency.fieldId !== src.currency.fieldId
        )
          return src.price.kind === 'calculated' && !onRecord
            ? `${price.label} keeps its currency in another field; keep a looked-up price a plain number or in one currency.`
            : `${price.label} keeps its currency in another field; collect ${label} in that currency.`;
      }
    }
    // The posting role: one per billed record type when lines choose.
    if (roleFieldId !== undefined) {
      if (!src.role)
        return `${invoice.label} lines choose their account; choose a posting role for ${label}.`;
      if (!allowed.has(src.role.roleId))
        return `Choose a posting role ${invoice.label} allows.`;
    } else if (src.role)
      return `${invoice.label} has one account for every line; a posting role cannot be chosen per record type.`;
    const code = src.taxCode;
    if (issue.tax) {
      if (code && 'code' in code && !TAX_CODE_PATTERN.test(code.code))
        return 'Choose a tax code from the catalog.';
      if (code && 'fieldId' in code) {
        const field = stored(src.entityId, code.fieldId);
        if (!field || field.fieldType.kind !== 'textFieldType')
          return `Choose a text field of ${label} for the tax code.`;
      }
    } else if (code)
      return `${invoice.label} is not taxed; leave the tax code out.`;
    const seen = new Set<string>();
    for (const pair of src.copy ?? []) {
      const fromField = stored(src.entityId, pair.from);
      const toField = fieldOn(docLineEntity, pair.to);
      if (!fromField) return `Choose a stored field of ${label} to copy.`;
      if (!toField) return `Choose a field of ${docLineLabel} to copy into.`;
      if (
        seen.has(pair.to) ||
        written.has(pair.to) ||
        calculated.has(pair.to) ||
        amountCurrency(def, fromField) ||
        amountCurrency(def, toField)
      )
        return `${toField.label} is calculated on the invoice; it cannot be copied.`;
      seen.add(pair.to);
      copied.add(pair.to);
      const problem = copyProblem(fromField, toField);
      if (problem) return problem;
    }
    if (src.words) {
      const problem = lineWordsProblem(
        def,
        src.words,
        { entityId: src.entityId, label },
        {
          entityId: docLineEntity,
          label: docLineLabel,
          taken: new Set([...written, ...calculated, ...seen]),
        },
      );
      if (problem) return problem;
      copied.add(src.words.toFieldId);
    }
  }
  // Nothing else a collected line cannot fill may be required on a line.
  const required = def.fields.find(
    (f) =>
      isActive(f) &&
      mustBeGiven(f) &&
      f.entity.targetId === docLineEntity &&
      !written.has(f.fieldId) &&
      !calculated.has(f.fieldId) &&
      !collect.sources.every(
        (src) =>
          src.words?.toFieldId === f.fieldId ||
          (src.copy ?? []).some((p) => p.to === f.fieldId),
      ),
  );
  if (required)
    return `${required.label} is required on ${docLineLabel}; collected lines cannot fill it.`;
  const requiredLink = def.relations.find(
    (r) =>
      isActive(r) &&
      mustBeGiven(r) &&
      r.sourceEntity.targetId === docLineEntity &&
      r.relationId !== docLines.relationId,
  );
  if (requiredLink)
    return `${docLineLabel} requires a link collected lines cannot fill.`;
  // One collect button per invoice type.
  const twins = documentGenerationsOf(def).filter(
    (g) =>
      g.operationId !== decl.operationId &&
      g.target.kind === 'collect' &&
      g.sourceEntityId === invoice.entityId,
  );
  if (twins.length > 0)
    return `${invoice.label} already collects through ${twins[0]!.label}; add the record type to it instead.`;
  return null;
}

/**
 * BILLABLE-SOURCES-1: the supply key of one collected record. It names the
 * record type and record only (no invoice type, no declaration), so a record
 * is billed once across every invoice type until its invoice is voided.
 */
export function collectSupplyKey(entityId: string, recordId: string): string {
  return JSON.stringify(['$billable', entityId, recordId]);
}

/** The supply key prefix of every collected record of one type. */
export function collectSupplyKeyPrefix(entityId: string): string {
  return JSON.stringify(['$billable', entityId]).slice(0, -1) + ',';
}

/**
 * The digest a collected line is drafted under (quantity, price, role, tax,
 * copied cells, earned day): a draft row with another digest is re-collected.
 */
export function collectSourceDigest(
  src: DocumentGenerationBillableSource,
): string {
  return createHash('sha256')
    .update(
      canonicalize({
        quantity: src.quantity,
        price: src.price,
        role: src.role ?? null,
        taxCode: src.taxCode ?? null,
        earned: src.earnedFieldId,
        copy: src.copy ?? [],
        ...(src.words && { words: src.words }),
      }),
    )
    .digest('hex');
}

/**
 * BILLED-CHARGE-1: every field and link of the billed record itself that a
 * collected invoice line is made from: its customer, currency, day, quantity,
 * price (with what a calculated one reads or is looked up by), tax code, and
 * the texts copied onto the line. Its stage is `billableStateIds`; its company
 * never changes. A value of a LINKED record is not the record's own.
 */
export function collectedFromIds(
  src: DocumentGenerationBillableSource,
): readonly string[] {
  const { quantity, price } = src;
  const calculated = price.kind === 'calculated' ? price : undefined;
  const lookups = calculated?.lookups ?? [];
  const reads = calculated
    ? termHeaderReads(calculated.expression as DerivedTerm)
    : [];
  const elsewhere = new Set([
    ...lookups.map((lookup) => lookup.valueFieldId),
    ...reads.map((read) => read.fieldId),
  ]);
  return [
    ...new Set([
      src.counterpartyRelationId,
      ...('fieldId' in src.currency ? [src.currency.fieldId] : []),
      src.earnedFieldId,
      ...(quantity.kind === 'field'
        ? [quantity.fieldId]
        : [quantity.startFieldId, quantity.endFieldId]),
      ...(price.kind === 'field' ? [price.fieldId] : []),
      ...(price.kind === 'linked' ? [price.relationId] : []),
      ...(calculated
        ? [...derivedOperandIds(calculated.expression as DerivedTerm)].filter(
            (id) => !elsewhere.has(id),
          )
        : []),
      ...reads.map((read) => read.relationId),
      ...lookups.flatMap((lookup) => [
        ...(lookup.band?.measureFieldId ? [lookup.band.measureFieldId] : []),
        ...(lookup.match ?? []).map((key) => key.recordKey),
      ]),
      ...(src.taxCode && 'fieldId' in src.taxCode ? [src.taxCode.fieldId] : []),
      ...(src.copy ?? []).map((cell) => cell.from),
      ...(src.words?.ownFieldId ? [src.words.ownFieldId] : []),
      ...(src.words?.link ? [src.words.link.relationId] : []),
    ]),
  ];
}

/**
 * EVERY-LINKED-1: what a "Bill lines" button makes an invoice line from, on
 * the billed line itself: its record, its amount and agreed deposit, the
 * account and tax it posts under, its day and the texts copied. The percent of
 * a share is a figure of the bill, so it is none of them.
 */
export function billedFromIds(
  bill: DocumentGenerationBillTarget,
  /** STAGE-BILLS-1: what the line is, and the cost its price was made of. */
  rules?: BillRules,
): readonly string[] {
  const { lines, earned } = bill;
  if (lines.kind !== 'relation') return [];
  return [
    lines.relationId,
    lines.amountFieldId,
    ...(lines.share?.depositFieldId ? [lines.share.depositFieldId] : []),
    ...(lines.role && 'fieldId' in lines.role ? [lines.role.fieldId] : []),
    ...(lines.taxCode && 'fieldId' in lines.taxCode
      ? [lines.taxCode.fieldId]
      : []),
    ...(earned.kind === 'field' ? [earned.fieldId] : []),
    ...(lines.copy ?? []).map((cell) => cell.from),
    ...(lines.words?.ownFieldId ? [lines.words.ownFieldId] : []),
    ...(lines.words?.link ? [lines.words.link.relationId] : []),
    ...(rules?.marks ? [rules.marks.fieldId] : []),
    ...(rules?.difference ? [rules.difference.expectedFieldId] : []),
  ];
}

/**
 * BILLABLE-SOURCES-1: quantity times price, rounded half-even to the cent.
 * Each operand is an exact decimal string; `divisor` scales the quantity
 * (3,600,000,000 for microseconds measured into hours). Undefined when an
 * operand is not a plain decimal.
 */
export function billableCents(
  quantity: string,
  price: string,
  divisor: bigint = 1n,
): bigint | undefined {
  const parse = (value: string) => {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
    if (!match) return undefined;
    const fraction = match[3] ?? '';
    const units = BigInt(match[2]! + fraction);
    return {
      units: match[1] ? -units : units,
      scale: 10n ** BigInt(fraction.length),
    };
  };
  const q = parse(quantity);
  const p = parse(price);
  if (!q || !p || divisor <= 0n) return undefined;
  const numerator = q.units * p.units * 100n;
  const denominator = q.scale * p.scale * divisor;
  const negative = numerator < 0n;
  const n = negative ? -numerator : numerator;
  let whole = n / denominator;
  const twice = (n % denominator) * 2n;
  if (twice > denominator || (twice === denominator && whole % 2n === 1n))
    whole += 1n;
  return negative ? -whole : whole;
}

/** RATED-SOURCES-1: most rows of one rate table a press reads. */
export const BAND_TABLE_ROW_CAP = 500;

/** RATED-SOURCES-1: the deepest nesting a calculated price may have. */
export const COLLECT_PRICE_DEPTH = 4;

function termDepth(term: DerivedTerm): number {
  switch (term.kind) {
    case 'field':
    case 'decimalLiteral':
    case 'path':
      return 0;
    case 'round':
      return 1 + termDepth(term.operand);
    case 'conditional': {
      const sides = (c: typeof term.when): number =>
        c.kind === 'compare'
          ? Math.max(termDepth(c.left), termDepth(c.right))
          : c.kind === 'not' || c.kind === 'yes'
            ? Number.POSITIVE_INFINITY
            : Math.max(...c.terms.map(sides));
      return (
        1 +
        Math.max(sides(term.when), termDepth(term.then), termDepth(term.else))
      );
    }
    case 'least':
    case 'greatest':
    case 'arithmetic':
      return 1 + Math.max(termDepth(term.left), termDepth(term.right));
    default:
      return Number.POSITIVE_INFINITY;
  }
}

/**
 * RATED-SOURCES-1: why a calculated price of one billable source cannot
 * bind, in a plain sentence; or the number fields it reads (for the currency
 * checks). The expression reads stored numbers or amounts of the billed record
 * (typed or stored formulas; never a total computed on read) and the value of
 * each lookup, each lookup is read by the expression, and nests at most four
 * levels. Each lookup's table is a record type you built (not a line table,
 * not the billed type, not the invoice); its value and band start are stored
 * numbers of a row; the measure, when named, is a stored number of the
 * billed record; each match pairs a field or link of a table row with one of
 * the record of the same kind.
 */
function calculatedPriceProblem(
  def: Def,
  src: DocumentGenerationBillableSource,
  price: DocumentGenerationCalculatedPrice,
  label: string,
  invoiceEntityId: string,
): string | Field[] {
  const computed = readOnlyComputed(def);
  const fieldOf = (entityId: string, fieldId: string) =>
    def.fields.find(
      (f) =>
        f.fieldId === fieldId &&
        f.entity.targetId === entityId &&
        isActive(f) &&
        !computed.has(f.fieldId),
    );
  const priceLike = (f: Field | undefined) =>
    f?.fieldType.kind === 'exactDecimalFieldType' ||
    f?.fieldType.kind === 'integerFieldType' ||
    f?.fieldType.kind === 'moneyFieldType';
  if (termDepth(price.expression) > COLLECT_PRICE_DEPTH)
    return `The price formula of ${label} nests more than ${String(COLLECT_PRICE_DEPTH)} levels; put part of it in a calculated field of ${label}.`;
  const read: Field[] = [];
  const looked = new Map<string, DocumentGenerationLookup>();
  for (const lookup of price.lookups ?? []) {
    const problem = lookupProblem(def, src, lookup, label, invoiceEntityId);
    if (problem) return problem;
    if (looked.has(lookup.valueFieldId))
      return `The price formula of ${label} looks the same value up twice; look it up once.`;
    looked.set(lookup.valueFieldId, lookup);
  }
  // RATED-SOURCES-2: a number read through a link of the billed record (one
  // hop, a live reference link) is read at the press. Each such field is
  // named once: values are keyed by field ID, so one field read through two
  // links, or a field the record or a lookup also holds, is refused.
  const linkedReads = termHeaderReads(price.expression as DerivedTerm);
  const viaLink = new Set<string>();
  for (const hop of linkedReads) {
    const relation = def.relations.find(
      (r) =>
        r.relationId === hop.relationId &&
        r.sourceEntity.targetId === src.entityId &&
        r.ownership === 'reference' &&
        isActive(r),
    );
    if (!relation || relation.targetEntity.targetId === src.entityId)
      return `The price formula of ${label} reads through a link ${label} does not have.`;
    if (
      viaLink.has(hop.fieldId) ||
      looked.has(hop.fieldId) ||
      fieldTermIds(price.expression).has(hop.fieldId)
    )
      return `The price formula of ${label} reads one value two ways; read it once.`;
    viaLink.add(hop.fieldId);
    const field = fieldOf(relation.targetEntity.targetId, hop.fieldId);
    if (!priceLike(field))
      return `The price formula of ${label} reads a value that is not a stored number of the record it links to.`;
    read.push(field!);
  }
  const operands = new Set(
    [...derivedOperandIds(price.expression as DerivedTerm)].filter(
      (fieldId) => !viaLink.has(fieldId),
    ),
  );
  for (const fieldId of operands) {
    const lookup = looked.get(fieldId);
    const field = lookup
      ? fieldOf(lookup.tableEntityId, fieldId)
      : fieldOf(src.entityId, fieldId);
    if (!priceLike(field))
      return lookup
        ? `Choose a number or amount of the looked-up table for the price of ${label}.`
        : `The price formula of ${label} reads a value that is not a stored number of ${label}.`;
    read.push(field!);
  }
  for (const fieldId of looked.keys())
    if (!operands.has(fieldId))
      return `The price formula of ${label} looks a value up it never reads; read it or remove the lookup.`;
  return read;
}

/** RATED-SOURCES-2: the field IDs a price term reads as `field` terms. */
function fieldTermIds(term: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(term)) for (const t of term) fieldTermIds(t, out);
  else if (term && typeof term === 'object') {
    const node = term as { kind?: unknown; fieldId?: unknown };
    if (node.kind === 'field' && typeof node.fieldId === 'string')
      out.add(node.fieldId);
    for (const value of Object.values(term)) fieldTermIds(value, out);
  }
  return out;
}

/** RATED-SOURCES-1: why one owner-table lookup cannot bind, or null. */
function lookupProblem(
  def: Def,
  src: DocumentGenerationBillableSource,
  lookup: DocumentGenerationLookup,
  label: string,
  invoiceEntityId: string,
): string | null {
  const table = def.entities.find((e) => e.entityId === lookup.tableEntityId);
  const tableIsLine = def.relations.some(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      r.sourceEntity.targetId === lookup.tableEntityId &&
      isActive(r),
  );
  if (
    !table ||
    !isActive(table) ||
    !/:entity\.custom_/u.test(lookup.tableEntityId) ||
    tableIsLine ||
    lookup.tableEntityId === src.entityId ||
    lookup.tableEntityId === invoiceEntityId
  )
    return `Choose a record type you built as the rate table of ${label}.`;
  const computed = readOnlyComputed(def);
  const fieldOf = (entityId: string, fieldId: string) =>
    def.fields.find(
      (f) =>
        f.fieldId === fieldId &&
        f.entity.targetId === entityId &&
        isActive(f) &&
        !computed.has(f.fieldId),
    );
  const plainNumber = (f: Field | undefined) =>
    (f?.fieldType.kind === 'exactDecimalFieldType' ||
      f?.fieldType.kind === 'integerFieldType') &&
    !amountCurrency(def, f);
  const value = fieldOf(lookup.tableEntityId, lookup.valueFieldId);
  if (
    value?.fieldType.kind !== 'exactDecimalFieldType' &&
    value?.fieldType.kind !== 'integerFieldType' &&
    value?.fieldType.kind !== 'moneyFieldType'
  )
    return `Choose a number or amount of ${table.label} for the price.`;
  if (lookup.band) {
    if (!plainNumber(fieldOf(lookup.tableEntityId, lookup.band.fromFieldId)))
      return `Choose a number of ${table.label} where each band starts.`;
    if (lookup.valueFieldId === lookup.band.fromFieldId)
      return `Choose another number of ${table.label} for the price.`;
    if (
      lookup.band.measureFieldId !== undefined &&
      !plainNumber(fieldOf(src.entityId, lookup.band.measureFieldId))
    )
      return `Choose a number of ${label} that picks its band.`;
  } else if (!lookup.match?.length)
    return `Match ${table.label} on a value of ${label}, or choose where each band starts.`;
  const keyOf = (entityId: string, key: string) => {
    const relation = def.relations.find(
      (r) =>
        r.relationId === key &&
        r.sourceEntity.targetId === entityId &&
        r.ownership === 'reference' &&
        isActive(r),
    );
    if (relation)
      return { kind: 'link', of: relation.targetEntity.targetId } as const;
    const field = fieldOf(entityId, key);
    const kind = field?.fieldType.kind;
    if (
      field &&
      !amountCurrency(def, field) &&
      (kind === 'textFieldType' ||
        kind === 'integerFieldType' ||
        kind === 'exactDecimalFieldType')
    )
      return { kind: kind === 'textFieldType' ? 'text' : 'number' } as const;
    return undefined;
  };
  const tableKeys = new Set<string>();
  for (const pair of lookup.match ?? []) {
    if (tableKeys.has(pair.tableKey))
      return `${table.label} is matched on one field twice; name it once.`;
    tableKeys.add(pair.tableKey);
    const a = keyOf(lookup.tableEntityId, pair.tableKey);
    const b = keyOf(src.entityId, pair.recordKey);
    if (!a)
      return `Choose a text, number or link of ${table.label} to match on.`;
    if (!b) return `Choose a text, number or link of ${label} to match on.`;
    if (a.kind !== b.kind || (a.kind === 'link' && a.of !== b.of))
      return `${table.label} and ${label} are matched on values of different kinds.`;
  }
  return null;
}

/**
 * RATED-SOURCES-1: the read shape of one lookup: what a press reads from each
 * row of its table. Rows read once per press are cached under this key, never
 * under the table alone: two sources on one table may read other columns.
 */
export function lookupReadKey(lookup: DocumentGenerationLookup): string {
  return JSON.stringify([
    lookup.tableEntityId,
    lookup.valueFieldId,
    lookup.band?.fromFieldId ?? null,
    (lookup.match ?? []).map((m) => m.tableKey),
  ]);
}

/** One row of a rate table as a press reads it (exact decimal text). */
export interface BandRow {
  /** Where its band starts; absent for a lookup without a band. */
  readonly from: string | null;
  readonly price: string | null;
  /** The row's match keys, in the order of `match`. */
  readonly keys: readonly (string | null)[];
}

/** The outcome of one band lookup. */
export type BandChoice =
  | { readonly kind: 'price'; readonly price: string; readonly from: string }
  | { readonly kind: 'none' }
  | { readonly kind: 'twice'; readonly from: string }
  | { readonly kind: 'noPrice'; readonly from: string }
  | { readonly kind: 'noStart' };

/** An exact decimal as a scaled integer pair; undefined when not one. */
function decimal(value: string): { units: bigint; scale: number } | undefined {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
  if (!match) return undefined;
  const fraction = withoutTrailing(match[3] ?? '', '0');
  const units = BigInt(match[2]! + fraction);
  return { units: match[1] ? -units : units, scale: fraction.length };
}

/** -1, 0 or 1 comparing two exact decimals; undefined when either is not one. */
export function compareDecimal(a: string, b: string): number | undefined {
  const x = decimal(a);
  const y = decimal(b);
  if (!x || !y) return undefined;
  const scale = Math.max(x.scale, y.scale);
  const left = x.units * 10n ** BigInt(scale - x.scale);
  const right = y.units * 10n ** BigInt(scale - y.scale);
  return left < right ? -1 : left > right ? 1 : 0;
}

/**
 * RATED-SOURCES-1: the band of one measured value among a rate table's rows.
 * A row belongs to the record's sheet when every key equals the record's
 * (numbers compared exactly, text and links as written; an empty key never
 * matches). Its band is the row with the largest start at or below the value:
 * a value on an edge is in the band that starts there, and only there. Two
 * rows of the sheet starting at the same value, a row with no start, or the
 * chosen row with no price are named, never guessed.
 */
export function selectBand(
  rows: readonly BandRow[],
  recordKeys: readonly (string | null)[],
  numericKeys: readonly boolean[],
  measure: string,
): BandChoice {
  const same = (a: string | null, b: string | null, numeric: boolean) =>
    a !== null &&
    b !== null &&
    (numeric ? compareDecimal(a, b) === 0 : a === b);
  const sheet = rows.filter((row) =>
    recordKeys.every((key, k) =>
      same(row.keys[k] ?? null, key, numericKeys[k] ?? false),
    ),
  );
  if (sheet.some((row) => row.from === null || decimal(row.from) === undefined))
    return { kind: 'noStart' };
  let best: BandRow | undefined;
  let twice = false;
  for (const row of sheet) {
    if (compareDecimal(row.from!, measure)! > 0) continue;
    const order =
      best === undefined ? 1 : compareDecimal(row.from!, best.from!)!;
    if (order > 0) {
      best = row;
      twice = false;
    } else if (order === 0) twice = true;
  }
  if (!best) return { kind: 'none' };
  if (twice) return { kind: 'twice', from: best.from! };
  if (best.price === null) return { kind: 'noPrice', from: best.from! };
  return { kind: 'price', price: best.price, from: best.from! };
}

/**
 * RATED-SOURCES-1: the one row of a lookup without a band: the row whose
 * keys all equal the record's. No row, two rows, or the row with no value
 * are named, never guessed.
 */
export function selectRow(
  rows: readonly BandRow[],
  recordKeys: readonly (string | null)[],
  numericKeys: readonly boolean[],
): BandChoice {
  const same = (a: string | null, b: string | null, numeric: boolean) =>
    a !== null &&
    b !== null &&
    (numeric ? compareDecimal(a, b) === 0 : a === b);
  const hits = rows.filter((row) =>
    recordKeys.every((value, k) =>
      same(row.keys[k] ?? null, value, numericKeys[k] ?? false),
    ),
  );
  if (!hits.length) return { kind: 'none' };
  if (hits.length > 1) return { kind: 'twice', from: '' };
  if (hits[0]!.price === null) return { kind: 'noPrice', from: '' };
  return { kind: 'price', price: hits[0]!.price, from: '' };
}

/**
 * RATED-SOURCES-1: the schema of a calculated price's expression, the one
 * number-only term of the formula language (Customize parses with it).
 */
export { collectPriceTermSchema } from './line-totals-schema.js';
