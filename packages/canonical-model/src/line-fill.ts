import { taxReasonFieldIds } from './document-tax-schema.js';
import { pricedValues, startingValues } from './starting-value-schema.js';
import { z } from 'zod';
import { canonicalize } from './canonicalize.js';
import { lineFillSchema, type LineFill } from './line-fill-schema.js';
import { quantityEntries, quantityOutputs } from './quantity-entry.js';
import { canonicalDecimalText, exactOf } from './line-totals.js';
import { postingRulesOf } from './posting-rule.js';
import {
  CanonicalIdSchema,
  type VersionedNormalizedApplicationPackage,
} from './schemas.js';

export const LINE_FILL_OPERATION_READER = 21;
/**
 * BOM-2: a fill declaring `mode`, `round` or `offset`. A runtime below this
 * rung would ignore them (filling an occupied record, or rounding half-up),
 * so a release declaring one asks for it. Next above the base's top,
 * renumbered at merge.
 */
export const LINE_FILL_APPEND_OPERATION_READER = 116;
export function declaresLineFillOptions(def: unknown): boolean {
  const fills = (def as { lineFills?: unknown } | null)?.lineFills;
  return (
    Array.isArray(fills) &&
    fills.some(
      (f) =>
        !!f &&
        typeof f === 'object' &&
        ('mode' in f || 'round' in f || 'offset' in f),
    )
  );
}
export const LINE_FILL_CAPABILITY = 'northstar.runtime:capability.line-fill';
export const LineFillBinding = lineFillSchema(CanonicalIdSchema).extend({
  sourceEntity: CanonicalIdSchema,
  sourceLineEntity: CanonicalIdSchema,
  targetLineEntity: CanonicalIdSchema,
  stateField: CanonicalIdSchema,
  createOperation: CanonicalIdSchema,
  updateOperation: CanonicalIdSchema,
  reads: z.array(
    z.strictObject({ entity: CanonicalIdSchema, query: CanonicalIdSchema }),
  ),
});
export type LineFillBinding = z.output<typeof LineFillBinding>;
export class LineFillRefusal extends Error {
  readonly details = Object.freeze({});
  readonly status = 422;
  constructor(readonly code: string) {
    super(code);
  }
}

export function scaledLineValue(
  source: unknown,
  quantity: unknown,
  batch: unknown,
  scale: number,
  round: 'halfUp' | 'up' = 'halfUp',
) {
  const number = (value: unknown) => {
    const parsed = typeof value === 'string' && exactOf(value);
    if (!parsed) throw new LineFillRefusal('lineFill.missingOperand');
    return parsed;
  };
  const s = number(source),
    q = number(quantity),
    b = number(batch);
  if (b.coefficient <= 0n)
    throw new LineFillRefusal('lineFill.nonpositiveBatch');
  const numerator = s.coefficient * q.coefficient * 10n ** BigInt(b.scale);
  const denominator = b.coefficient * 10n ** BigInt(s.scale + q.scale);
  const magnitude = numerator < 0n ? -numerator : numerator;
  const places = 10n ** BigInt(scale);
  // One division of the exact product: half-up at the field's places, or
  // `up` to whole units, away from zero (BOM-2 review 1: 1 ÷ 3 bolt is 1).
  const rounded =
    round === 'up'
      ? ((magnitude + denominator - 1n) / denominator) * places
      : (2n * magnitude * places + denominator) / (2n * denominator);
  if (rounded === 0n && magnitude !== 0n)
    throw new LineFillRefusal('lineFill.roundsToZero');
  return canonicalDecimalText(numerator < 0n ? -rounded : rounded, scale);
}

type Pkg = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = Pkg['fields'][number];
function baseUnit(field: Field) {
  return field.fieldType.kind === 'quantityFieldType'
    ? field.fieldType.baseUnit.targetId
    : null;
}
function exact(field: Field | undefined) {
  return (
    field &&
    ['integerFieldType', 'exactDecimalFieldType', 'quantityFieldType'].includes(
      field.fieldType.kind,
    )
  );
}
export function hasLineFills(def: unknown): boolean {
  return !!def && typeof def === 'object' && 'lineFills' in def;
}
/**
 * The fields a fill never writes (money, derived, calculated, totals, roll-ups,
 * state, tax and open-item fields) and the measured fields it never reads or
 * writes: the binder's own sets, also read by the Customize offer and apply
 * (BOM-1) so they say in a sentence what the binder would refuse.
 */
export function lineFillGuardedFields(
  revision: VersionedNormalizedApplicationPackage,
): {
  readonly money: ReadonlySet<string>;
  readonly protectedIds: ReadonlySet<string>;
  readonly measuredFields: ReadonlySet<string>;
} {
  const pkg = revision as Pkg;
  const money = new Set<string>(
    pkg.entities.flatMap((e) =>
      (e.reportSource?.amounts ?? []).map((a) => a.fieldId),
    ),
  );
  const protectedIds = new Set<string>([
    ...money,
    // LOOKUP-KEEP-1: only the server says what was looked up and where.
    ...startingValues(pkg.resolvedValues).flatMap((rule) => [
      rule.basisFieldId,
      rule.referenceValueFieldId,
    ]),
    ...(pkg.derivedDecimals ?? []).map((d) => d.fieldId),
    ...(pkg.derivedTotals ?? []).map((d) => d.fieldId),
    ...(pkg.rollups ?? []).map((d) => d.fieldId),
    ...(pkg.calculatedDisplayFields ?? []).map((d) => d.fieldId),
    ...pkg.stateMachines.map((m) => m.stateField.fieldId),
    ...(pkg.documentTaxes ?? []).flatMap((t) =>
      Object.values(t).filter((v): v is string => typeof v === 'string'),
    ),
    // SALES-TAX-T4A: a reason is a person's own, and a place decides the tax.
    // A kind may be filled, as a button may write it.
    ...taxReasonFieldIds(pkg),
    ...(pkg.documentTaxes ?? []).flatMap((t) =>
      t.rules ? [t.rules.placeFieldId] : [],
    ),
    ...(pkg.openItems ?? []).flatMap((i) => [
      i.subtotalFieldId,
      i.totalFieldId,
      i.balanceFieldId,
      i.appliedFieldId,
      i.lines?.amountFieldId ?? '',
    ]),
  ]);
  // A stored decimal in a measured entry carries a base unit that is not
  // encoded by its field type. A numeric copy or scale cannot preserve it.
  const measuredFields = new Set(
    quantityEntries(pkg).flatMap((entry) => [
      entry.fieldId,
      entry.enteredFieldId,
      entry.enteredCodeId,
      ...quantityOutputs(entry),
    ]),
  );
  return { money, protectedIds, measuredFields };
}

function bind(pkg: Pkg, fill: LineFill) {
  function refuse(reason: string): never {
    throw new LineFillRefusal('lineFill.' + reason);
  }
  const entity = (id: string) =>
    pkg.entities.find((e) => e.entityId === id && e.lifecycle === 'active');
  const relation = (id: string) =>
    pkg.relations.find((r) => r.relationId === id && r.lifecycle === 'active');
  const field = (id: string, owner: string) =>
    pkg.fields.find(
      (f) =>
        f.fieldId === id &&
        f.entity.targetId === owner &&
        f.lifecycle === 'active',
    );
  const child = (id: string, parent: string) => {
    const r = relation(id);
    if (
      !r ||
      !r.required ||
      r.ownership !== 'parentScopedChild' ||
      r.targetEntity.targetId !== parent ||
      r.sourceEntity.targetId === parent ||
      !entity(r.sourceEntity.targetId) ||
      entity(r.sourceEntity.targetId)?.companyOwnership !==
        entity(parent)?.companyOwnership
    )
      refuse('invalidLineRelation');
    return r.sourceEntity.targetId;
  };
  if (
    pkg.operations.some((o) => o.operationId === fill.id) ||
    pkg.lineFills?.filter((f) => f.id === fill.id).length !== 1
  )
    refuse('duplicateId');
  if (entity(fill.targetEntity)?.companyOwnership !== 'entityOwned')
    refuse('targetCompany');
  const link = relation(fill.sourceLink);
  if (
    !link ||
    link.ownership !== 'reference' ||
    link.sourceEntity.targetId !== fill.targetEntity ||
    !entity(link.targetEntity.targetId)
  )
    refuse('invalidSourceLink');
  const sourceEntity = link.targetEntity.targetId;
  const targetLineEntity = child(fill.targetLines, fill.targetEntity);
  if (
    pricedValues(pkg.resolvedValues).some(
      (rule) => rule.entityId === targetLineEntity,
    )
  )
    refuse('resolvedPriceTarget');
  const sourceLineEntity = child(fill.sourceLines, sourceEntity);
  const machine = pkg.stateMachines.find(
    (m) => m.entity.targetId === fill.targetEntity && m.lifecycle === 'active',
  );
  if (
    !machine ||
    fill.allowedStates.some(
      (s) => !machine.states.some((state) => state.stateId === s),
    )
  )
    refuse('invalidStates');
  for (const op of pkg.operations) {
    const post = op.documentPosting;
    if (
      op.lifecycle === 'active' &&
      post?.header.entity === fill.targetEntity &&
      fill.allowedStates.some((s) => s !== machine.initialState.targetId)
    )
      refuse('frozenState');
  }
  if (
    pkg.openItems?.some(
      (item) =>
        item.entityId === fill.targetEntity &&
        item.lines?.relationId === fill.targetLines &&
        fill.allowedStates.some((state) => state !== item.states.draft),
    )
  )
    refuse('frozenState');
  // POSTING-RULES-1 (orchestrator ruling, third round): a posted record's
  // lines are locked while a posting rule reads them, so a fill on a ruled
  // type never names the rule's posted state (the press refuses it too).
  if (
    postingRulesOf(pkg).some(
      (rule) =>
        rule.sourceTypeId === fill.targetEntity &&
        rule.lineRelationId === fill.targetLines &&
        rule.legs.some(
          (leg) => leg.scope === 'line' || leg.amount.kind === 'lineSum',
        ) &&
        fill.allowedStates.includes(
          machine.transitions.find((t) => t.transitionId === rule.postStepId)
            ?.toState.targetId ?? '',
        ),
    )
  )
    refuse('frozenState');
  const { money, protectedIds, measuredFields } = lineFillGuardedFields(pkg);
  const scaleUnit = (id: string, owner: string) => {
    if (measuredFields.has(id)) refuse('measuredScaleOperand');
    const operand = field(id, owner);
    if (!operand || !exact(operand) || money.has(id)) refuse('invalidScale');
    return baseUnit(operand);
  };
  const targetUnit = scaleUnit(
    fill.scale.targetQuantityField,
    fill.targetEntity,
  );
  if (
    fill.scale.sourceBatchField &&
    targetUnit !== scaleUnit(fill.scale.sourceBatchField, sourceEntity)
  )
    refuse('incompatibleUnit');
  const readEntities = new Set([
    fill.targetEntity,
    sourceEntity,
    sourceLineEntity,
  ]);
  const targets = new Set<string>();
  for (const pair of fill.map) {
    if (measuredFields.has(pair.from) || measuredFields.has(pair.to))
      refuse('measuredMapping');
    if (targets.has(pair.to) || protectedIds.has(pair.to))
      refuse('unwritableTarget');
    targets.add(pair.to);
    const from = field(pair.from, sourceLineEntity),
      to = field(pair.to, targetLineEntity);
    if (!from || !to) {
      const a = relation(pair.from),
        b = relation(pair.to);
      if (
        !a ||
        !b ||
        a.ownership !== 'reference' ||
        b.ownership !== 'reference' ||
        a.sourceEntity.targetId !== sourceLineEntity ||
        b.sourceEntity.targetId !== targetLineEntity ||
        a.targetEntity.targetId !== b.targetEntity.targetId ||
        pair.scaled
      )
        refuse('incompatibleLink');
      readEntities.add(a.targetEntity.targetId);
      continue;
    }
    if (
      to.numbering ||
      to.fieldType.kind === 'moneyFieldType' ||
      to.fieldType.kind === 'addressFieldType' ||
      money.has(from.fieldId) ||
      pkg.dateTimeFields?.some(
        (d) => d.fieldId === pair.from || d.fieldId === pair.to,
      ) ||
      pkg.connectorBindings?.some(
        (d) => d.fieldId === pair.from || d.fieldId === pair.to,
      )
    )
      refuse('unwritableTarget');
    const a = from.fieldType,
      b = to.fieldType;
    if (pair.scaled ? !exact(from) || !exact(to) : a.kind !== b.kind)
      refuse('incompatibleField');
    if (baseUnit(from) !== baseUnit(to)) refuse('incompatibleUnit');
    if (
      !pair.scaled &&
      !exact(from) &&
      a.kind !== 'textFieldType' &&
      canonicalize(a) !== canonicalize(b)
    )
      refuse('incompatibleField');
  }
  if (fill.offset !== undefined) {
    const pair = fill.map.find((p) => p.to === fill.offset);
    const target = field(fill.offset, targetLineEntity);
    if (
      fill.mode !== 'append' ||
      !pair ||
      pair.scaled ||
      target?.fieldType.kind !== 'integerFieldType'
    )
      refuse('invalidOffset');
  }
  const writer = (id: string, kind: string) => {
    const ops = pkg.operations.filter(
      (o) =>
        o.lifecycle === 'active' &&
        o.effect.kind === kind &&
        'entity' in o.effect &&
        o.effect.entity.targetId === id,
    );
    if (ops.length !== 1) refuse('ambiguousWriter');
    return ops[0]!;
  };
  const update = writer(fill.targetEntity, 'updateRecordEffect');
  const create = writer(targetLineEntity, 'createRecordEffect');
  const reads = [...readEntities].sort().map((entity) => {
    const query = pkg.queries.find(
      (q) =>
        q.lifecycle === 'active' &&
        q.queryType === 'get' &&
        q.tier === 'q0' &&
        q.sourceEntity.targetId === entity &&
        (entity !== fill.targetEntity ||
          q.queryId === update.readBack.targetId),
    );
    const requiredFields = [
      ...(entity === fill.targetEntity ? [fill.scale.targetQuantityField] : []),
      ...(entity === sourceEntity && fill.scale.sourceBatchField
        ? [fill.scale.sourceBatchField]
        : []),
      ...(entity === sourceLineEntity
        ? fill.map.filter((p) => field(p.from, entity)).map((p) => p.from)
        : []),
    ];
    if (
      !query ||
      !('selections' in query) ||
      !requiredFields.every((id) =>
        query.selections.some((s) => s.field.targetId === id),
      )
    )
      refuse('missingRead');
    return { entity, query: query.queryId };
  });
  const binding = LineFillBinding.parse({
    ...fill,
    sourceEntity,
    sourceLineEntity,
    targetLineEntity,
    stateField: machine.stateField.fieldId,
    createOperation: create.operationId,
    updateOperation: update.operationId,
    reads,
  });
  const exclusions = pkg.operationRoleNarrowings
    ?.filter((n) => n.operationId === update.operationId)
    .map((n) => n.roleKey);
  return {
    operationId: fill.id,
    lineFill: binding,
    tier: 'o1' as const,
    confirmation: 'humanRequired' as const,
    lifecycle: 'active' as const,
    permissionId: update.permission.targetId,
    precondition: update.precondition,
    readBackQueryId: update.readBack.targetId,
    ...(exclusions?.length ? { excludedRoleKeys: exclusions } : {}),
    effect: {
      kind: 'registeredCapabilityEffect' as const,
      schemaVersion: 'v6',
      capability: {
        kind: 'capabilityReference',
        schemaVersion: 'v6',
        targetId: LINE_FILL_CAPABILITY,
      },
    },
    inputContract: {
      schemaVersion: 'northstar.module-input-contract/v1',
      closedArgumentKeys: ['arguments', 'expectedRevision', 'recordId'],
      fields: [],
      relationInputs: [],
      writableFieldIds: [],
    },
  };
}
export function lineFillOperations(pkg: VersionedNormalizedApplicationPackage) {
  return pkg.languageVersion === 'v6'
    ? (pkg.lineFills ?? []).map((fill) => bind(pkg, fill))
    : [];
}
export function lineFillCatalogMatches(
  pkg: VersionedNormalizedApplicationPackage,
  catalog: unknown,
) {
  const ops =
    (
      catalog as
        | {
            operations?: {
              lineFill?: unknown;
              effect?: { capability?: { targetId?: string } };
            }[];
          }
        | undefined
    )?.operations ?? [];
  const actual = ops.filter(
    (o) =>
      o.lineFill || o.effect?.capability?.targetId === LINE_FILL_CAPABILITY,
  );
  try {
    return canonicalize(actual) === canonicalize(lineFillOperations(pkg));
  } catch {
    return false;
  }
}
