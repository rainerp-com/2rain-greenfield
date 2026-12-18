import type {
  ReportCurrencyBinding,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';
import { createHash } from 'node:crypto';

import type {
  DocumentGenerationBillTarget,
  DocumentGenerationDeclaration,
  DocumentGenerationMapping,
} from './document-generation-schema.js';
import { canonicalize } from './canonicalize.js';
import { TAX_CODE_PATTERN } from './document-tax.js';
import { CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS } from './layout.js';
import { bindOpenItems, isOpenItemIssue } from './open-item.js';
import {
  PRICED_LINES_NOT_SUPPLIED,
  pricedLineEntities,
} from './line-pricing.js';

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
/** Most records one per-line press raises (design note §Cap, am. 5). */
export const DOCGEN_PER_LINE_CAP = 25;
/** Most header cells one supplied row may be fenced on (0159 header_fence). */
export const DOCGEN_HEADER_FENCE_CAP = 12;

export {
  documentGenerationSchemas,
  type DocumentGenerationBillTarget,
  type DocumentGenerationDeclaration,
  type DocumentGenerationMapping,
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

/** Why one field cannot be copied into another, or null. */
function copyProblem(from: Field, to: Field): string | null {
  const a = from.fieldType,
    b = to.fieldType;
  const pair = `${from.label} cannot be copied into ${to.label}`;
  if (a.kind !== b.kind) return `${pair}: they hold different kinds of value.`;
  switch (a.kind) {
    case 'enumFieldType':
      return `${pair}: choices are not copied between record types yet.`;
    case 'dateTimeFieldType':
      return `${pair}: date-times are not copied between record types yet.`;
    case 'addressFieldType':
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
function amountCurrency(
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
  map: readonly DocumentGenerationMapping[],
  fromHolders: DocumentGenerationHolder | readonly DocumentGenerationHolder[],
  to: DocumentGenerationHolder,
  skip: ReadonlySet<string>,
  copied: ReadonlyMap<string, string>,
  builtInTarget = false,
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
          f.presence === 'required' &&
          !skip.has(f.fieldId) &&
          !written.has(f.fieldId),
      )
      .map((f) => f.fieldId),
    links: v6.relations
      .filter(
        (r) =>
          r.sourceEntity.targetId === to.entityId &&
          isActive(r) &&
          r.required &&
          !skip.has(r.relationId),
      )
      .map((r) => r.relationId),
  };
}

function pairProblem(
  def: Def,
  pair: DocumentGenerationMapping,
  fromHolders: DocumentGenerationHolder | readonly DocumentGenerationHolder[],
  to: DocumentGenerationHolder,
  skip: ReadonlySet<string>,
  copied: ReadonlyMap<string, string>,
  // X5-DOCGEN-3b: a built-in target's create refuses an over-long text by
  // name at the press (its own check), so a longer text may be copied in.
  builtInTarget = false,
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
    if (sourceField && targetField) {
      const shorterText =
        builtInTarget &&
        sourceField.fieldType.kind === 'textFieldType' &&
        targetField.fieldType.kind === 'textFieldType';
      const problem =
        (shorterText ? null : copyProblem(sourceField, targetField)) ??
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
      f.presence === 'required' &&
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
      r.required &&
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
): { readonly unit?: LineUnit } | string {
  if (def.languageVersion !== 'v6' || decl.target.kind !== 'create') return {};
  const v6 = def as Def;
  const create = decl.target;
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

export function documentGenerationProblem(
  def: VersionedNormalizedApplicationPackage,
  decl: DocumentGenerationDeclaration,
): string | null {
  if (def.languageVersion !== 'v6') return 'Choose a v6 release.';
  const v6 = def as Def;
  const header = (entityId: string, role: string, admitted = false) => {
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
      isLine
    )
      return `Choose a company-owned record type you built as the ${role}.`;
    return { entityId, label: entity.label };
  };
  // BUILTIN-LINKS-2: a built-in company document may be the source (a sales
  // order raising a purchase order); it raises, it never bills.
  const builtInSource = builtInGenerationSource(def, decl.sourceEntityId);
  const source = header(
    decl.sourceEntityId,
    'record to raise from',
    builtInSource,
  );
  if (typeof source === 'string') return source;
  if (builtInSource && decl.target.kind === 'bill')
    return `${source.label} cannot bill onto an invoice from a button; choose a record to create.`;
  if (decl.target.kind === 'bill') {
    const problem = billProblem(v6, decl, decl.target, source);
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
  const back =
    create.backLinkRelationId === undefined
      ? undefined
      : v6.relations.find(
          (r) =>
            r.relationId === create.backLinkRelationId &&
            r.ownership === 'reference' &&
            r.sourceEntity.targetId === target.entityId &&
            r.targetEntity.targetId === source.entityId &&
            isActive(r),
        );
  // D2(b): a built-in target may go without a back link (the once-store
  // keeps what was raised from what); a tenant target never does.
  if (!back && (!builtIn || create.backLinkRelationId !== undefined))
    return `Choose a link on ${target.label} to ${source.label}, so the new record points back.`;
  const stamp = new Set(admission?.stamp ?? []);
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
    if (create.lines) {
      if (admission!.lines?.relation !== create.lines.toRelationId)
        return `${target.label} lines cannot be filled by a button.`;
      const lineOutside = lineCopies(create.lines).find(
        (p) => !lineAllowed.has(p.to),
      );
      if (lineOutside)
        return `${labelOf(lineOutside.to)} cannot be filled by a button on ${target.label}.`;
    }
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
  const copied = new Map(
    [...create.header, ...(create.lines ? lineCopies(create.lines) : [])].map(
      (p) => [p.to, p.from] as const,
    ),
  );
  const headerProblem = mappingProblem(
    v6,
    create.header,
    perLine ? [source, perLine] : source,
    target,
    new Set([...(back ? [back.relationId] : []), ...stamp]),
    copied,
    builtIn,
  );
  if (headerProblem) return headerProblem;
  const lines = create.lines;
  if (lines) {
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
      const numeric = (f: Field | undefined): f is Field =>
        f?.fieldType.kind === 'exactDecimalFieldType' ||
        f?.fieldType.kind === 'quantityFieldType';
      if (
        !numeric(needed) ||
        !numeric(have) ||
        needed.fieldId === have.fieldId ||
        needed.fieldType.kind !== have.fieldType.kind ||
        readOnlyComputed(v6).has(have.fieldId)
      )
        return `Choose two different stored numbers of ${fromLines.label}, counted alike, for what a line needs and what it has.`;
      // Both operands copy into the target field (the needed one through the
      // line copies below), so the difference fits its decimals and unit.
      const into = v6.fields.find(
        (f) =>
          f.fieldId === short.toFieldId &&
          f.entity.targetId === toLines.entityId &&
          isActive(f),
      );
      const haveProblem = into && copyProblem(have, into);
      if (haveProblem) return haveProblem;
    }
    const problem = mappingProblem(
      v6,
      lineCopies(lines),
      fromLines,
      toLines,
      new Set([
        toLines.relation.relationId,
        docgenLineNumberFieldId(toLines.entityId),
      ]),
      copied,
      builtIn,
    );
    if (problem) return problem;
  }
  // BUILTIN-LINKS-2 (review S1): the line quantity keeps its unit.
  const unitNeed = docgenLineUnit(def, decl);
  if (typeof unitNeed === 'string') return unitNeed;
  if (
    canonicalize(unitNeed.unit ?? null) !==
    canonicalize(create.lines?.unit ?? null)
  )
    return `${decl.label} must check each line's unit as ${target.label} declares.`;
  return operationProblem(def, decl, source);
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
): readonly DocumentGenerationMapping[] {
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
  if (decl.target.kind === 'bill' && op.confirmation !== 'humanRequired')
    return `${decl.label} bills money; a person must confirm each press.`;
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
    const message = documentGenerationProblem(def, decl);
    return message ? [{ operationId: decl.operationId, message }] : [];
  });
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
  // BILLING-RULES-REDO-1 fix lane: a billed line's amount is written as
  // supplied; a priced line type would store it without its rules.
  if (pricedLineEntities(def).has(docLines.entityId))
    return `${document.label}: ${PRICED_LINES_NOT_SUPPLIED}`;
  const fieldOn = (entityId: string, fieldId: string) =>
    def.fields.find(
      (f) =>
        f.fieldId === fieldId && f.entity.targetId === entityId && isActive(f),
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
  const link = linkOn(source.entityId, bill.counterpartyRelationId);
  if (!link || link.targetEntity.targetId !== party?.targetEntity.targetId)
    return `Choose a link of ${source.label} to the ${document.label}'s customer.`;
  if ('fieldId' in bill.currency) {
    const currency = fieldOn(source.entityId, bill.currency.fieldId);
    if (!currency || readOnlyComputed(def).has(currency.fieldId))
      return `Choose a stored currency field of ${source.label}.`;
  }
  const lines = lineTable(def, source.entityId, bill.lines.relationId);
  if (!lines) return `Choose a line table of ${source.label} to bill.`;
  // A11: a stored amount of the line, in cents at most.
  const amount = fieldOn(lines.entityId, bill.lines.amountFieldId);
  const amountType = amount?.fieldType;
  const amountCurrencyOf = amount && lineAmountCurrency(def, amount);
  if (
    !amount ||
    readOnlyComputed(def).has(amount.fieldId) ||
    (amountType?.kind !== 'moneyFieldType' &&
      amountType?.kind !== 'exactDecimalFieldType') ||
    !amountCurrencyOf
  )
    return `Choose an amount of ${lines.label} to bill: a stored amount in a currency.`;
  if ('scale' in amountType && amountType.scale > 2)
    return `${amount.label} keeps more than 2 decimals; invoices hold cents.`;
  // Fix round 1: a fixed-currency amount bills only in that fixed code; a
  // stored currency field could name another and mislabel every cent.
  if (
    amountCurrencyOf.kind === 'fixed' &&
    (!('code' in bill.currency) ||
      amountCurrencyOf.currencyCode !== bill.currency.code)
  )
    return `${amount.label} is in ${amountCurrencyOf.currencyCode}; bill it in ${amountCurrencyOf.currencyCode}.`;
  if (
    amountCurrencyOf.kind === 'stored' &&
    (!('fieldId' in bill.currency) ||
      amountCurrencyOf.fieldId !== bill.currency.fieldId)
  )
    return `${amount.label} keeps its currency in another field; bill it in that currency.`;
  // A2 / X1: the posting role, per line.
  const roleFieldId = item.posting?.counterRole.lineRoleFieldId;
  const allowed = new Set<string>(
    item.posting?.counterRole.allowedRoleIds ?? [],
  );
  const role = bill.lines.role;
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
  const code = bill.lines.taxCode;
  if (issue.tax) {
    if (!code) return `${document.label} is taxed; choose a tax code.`;
    if ('code' in code && !TAX_CODE_PATTERN.test(code.code))
      return 'Choose a tax code from the catalog.';
    if ('fieldId' in code) {
      const field =
        fieldOn(lines.entityId, code.fieldId) ??
        fieldOn(source.entityId, code.fieldId);
      if (!field || field.fieldType.kind !== 'textFieldType')
        return `Choose a text field of ${source.label} or its lines for the tax code.`;
    }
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
    ...(issue.tax ? [issue.tax.lineTaxCodeFieldId] : []),
    docgenLineNumberFieldId(docLineEntity),
  ]);
  const calculated = serverWritten(def);
  const totals = new Set<string>();
  for (const total of (
    def as Def & {
      derivedDecimals?: readonly {
        fieldId: string;
        inputs?: readonly unknown[];
      }[];
    }
  ).derivedDecimals ?? [])
    for (const input of JSON.stringify(total).match(
      /"[a-z][a-z0-9.]*:field\.[a-z0-9_.-]+"/gu,
    ) ?? [])
      totals.add(input.slice(1, -1));
  const seen = new Set<string>();
  for (const pair of bill.lines.copy ?? []) {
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
    if (amountCurrency(def, from) || amountCurrency(def, to))
      return `${to.label} is calculated on the invoice; it cannot be copied.`;
  }
  // Nothing else the drafted invoice cannot fill may be required.
  const headerWritten = new Set<string>([
    item.currencyFieldId,
    item.stateFieldId,
    ...calculated,
  ]);
  const required = def.fields.find(
    (f) =>
      isActive(f) &&
      f.presence === 'required' &&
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
      r.required &&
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
      g.target.lines.relationId === bill.lines.relationId &&
      g.target.documentEntityId === bill.documentEntityId,
  );
  if (twins.length > 0)
    return `${lines.label} already bills onto ${document.label} through ${twins[0]!.label}; give its lines a choice for the posting role instead.`;
  return null;
}

/**
 * N3: the digest of what a drafted line was billed under (role map, tax,
 * earned day, amount field, copied cells). A draft row with another digest is
 * stale; issued rows are never compared.
 */
export function billDeclarationDigest(
  bill: DocumentGenerationBillTarget,
): string {
  return createHash('sha256')
    .update(
      canonicalize({
        amount: bill.lines.amountFieldId,
        role: bill.lines.role ?? null,
        taxCode: bill.lines.taxCode ?? null,
        earned: bill.earned,
        copy: bill.lines.copy ?? [],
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
