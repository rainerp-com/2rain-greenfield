import type {
  ReportCurrencyBinding,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';
import type {
  DocumentGenerationDeclaration,
  DocumentGenerationMapping,
} from './document-generation-schema.js';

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

export {
  documentGenerationSchemas,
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
  from: DocumentGenerationHolder,
  to: DocumentGenerationHolder,
  skip: ReadonlySet<string>,
  copied: ReadonlyMap<string, string>,
): string | null {
  const seen = new Set<string>();
  for (const pair of map) {
    if (seen.has(pair.to))
      return `${to.label} has two values copied into one field.`;
    seen.add(pair.to);
    const problem = pairProblem(def, pair, from, to, skip, copied);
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
  from: DocumentGenerationHolder,
  to: DocumentGenerationHolder,
  skip: ReadonlySet<string>,
  copied: ReadonlyMap<string, string>,
): string | null {
  const fieldOf = (entityId: string, id: string) =>
    def.fields.find(
      (f) => f.fieldId === id && f.entity.targetId === entityId && isActive(f),
    );
  const linkOf = (entityId: string, id: string) =>
    def.relations.find(
      (r) =>
        r.relationId === id &&
        r.sourceEntity.targetId === entityId &&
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
      const problem =
        copyProblem(sourceField, targetField) ??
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

/** The line-number field Customize gives every line table, if present. */
export function docgenLineNumberFieldId(lineEntityId: string): string {
  return `${lineEntityId.replace(':entity.', ':field.')}_line_number`;
}

/**
 * The refusal, in a plain sentence, of one declared generation; null when it
 * binds.
 */
export function documentGenerationProblem(
  def: VersionedNormalizedApplicationPackage,
  decl: DocumentGenerationDeclaration,
): string | null {
  if (def.languageVersion !== 'v6') return 'Choose a v6 release.';
  const v6 = def as Def;
  const header = (entityId: string, role: string) => {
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
      !/:entity\.custom_/u.test(entityId) ||
      (entity as { companyOwnership?: string }).companyOwnership !==
        'entityOwned' ||
      isLine
    )
      return `Choose a company-owned record type you built as the ${role}.`;
    return { entityId, label: entity.label };
  };
  const source = header(decl.sourceEntityId, 'record to raise from');
  if (typeof source === 'string') return source;
  const target = header(decl.target.entityId, 'record to create');
  if (typeof target === 'string') return target;
  if (source.entityId === target.entityId)
    return `Choose another record type to create; ${source.label} cannot raise itself.`;
  const back = v6.relations.find(
    (r) =>
      r.relationId === decl.target.backLinkRelationId &&
      r.ownership === 'reference' &&
      r.sourceEntity.targetId === target.entityId &&
      r.targetEntity.targetId === source.entityId &&
      isActive(r),
  );
  if (!back)
    return `Choose a link on ${target.label} to ${source.label}, so the new record points back.`;
  if (decl.gateStateIds) {
    const machine = v6.stateMachines.find(
      (m) => m.entity.targetId === source.entityId && isActive(m),
    );
    const states = new Set<string>(machine?.states.map((s) => s.stateId) ?? []);
    if (decl.gateStateIds.some((s) => !states.has(s)))
      return `Choose states of ${source.label} for when the button can be used.`;
  }
  // Every copy of the button, target to source (header and line IDs differ).
  const copied = new Map(
    [...decl.target.header, ...(decl.target.lines?.map ?? [])].map(
      (p) => [p.to, p.from] as const,
    ),
  );
  const headerProblem = mappingProblem(
    v6,
    decl.target.header,
    source,
    target,
    new Set([back.relationId]),
    copied,
  );
  if (headerProblem) return headerProblem;
  const lines = decl.target.lines;
  if (lines) {
    const fromLines = lineTable(v6, source.entityId, lines.fromRelationId);
    if (!fromLines) return `Choose a line table of ${source.label} to copy.`;
    const toLines = lineTable(v6, target.entityId, lines.toRelationId);
    if (!toLines) return `Choose a line table of ${target.label} to copy into.`;
    const problem = mappingProblem(
      v6,
      lines.map,
      fromLines,
      toLines,
      new Set([
        toLines.relation.relationId,
        docgenLineNumberFieldId(toLines.entityId),
      ]),
      copied,
    );
    if (problem) return problem;
  }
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
