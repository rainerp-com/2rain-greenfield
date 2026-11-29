import { canonicalize } from './canonicalize.js';
import { z } from 'zod';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

export const QUANTITY_ENTRY_OPERATION_READER = 17;

export function quantityEntrySchema(id: z.ZodType<string>) {
  const catalogue = { entityId: id, queryId: id };
  return z.strictObject({
    entityId: id,
    fieldId: id,
    enteredFieldId: id,
    enteredCodeId: id,
    baseCodeId: id,
    evidence: z.strictObject({
      numerator: id,
      denominator: id,
      direction: id,
      sourceId: id,
      revision: id,
      ownerId: id,
      companyId: id,
      enteredPlaces: id,
      basePlaces: id,
    }),
    unit: z.strictObject({
      ...catalogue,
      codeId: id,
      labelId: id,
      placesId: id,
    }),
    conversion: z.strictObject({
      ...catalogue,
      fromRelationId: id,
      toRelationId: id,
      numeratorId: id,
      denominatorId: id,
      ownerRelationId: id.optional(),
    }),
    fixed: z
      .strictObject({ unitId: id, code: z.string().min(1).max(80) })
      .optional(),
    owner: z
      .strictObject({ ...catalogue, relationId: id, baseCodeId: id })
      .optional(),
  });
}
export type QuantityEntry = z.infer<ReturnType<typeof quantityEntrySchema>>;
export const quantityEntryPins = z
  .array(quantityEntrySchema(z.string().min(1)))
  .nonempty();

export function quantityOutputs(entry: QuantityEntry) {
  return [entry.baseCodeId, ...Object.values(entry.evidence)];
}
export function quantityEntries(
  revision: VersionedNormalizedApplicationPackage,
): readonly QuantityEntry[] {
  return revision.languageVersion === 'v6'
    ? (revision.quantityEntries ?? [])
    : [];
}

export function quantityEntriesFor(
  revision: VersionedNormalizedApplicationPackage,
  entityId: string,
) {
  return quantityEntries(revision).filter((b) =>
    [b.entityId, b.unit.entityId, b.conversion.entityId].includes(entityId),
  );
}

/** Bind each role to an active field, to-one relation and unfiltered registered read. */
export function invalidQuantityEntry(
  revision: VersionedNormalizedApplicationPackage,
): string | undefined {
  if (revision.languageVersion !== 'v6') return;
  const assigned = new Set<string>();
  const catalogues = new Map<string, string>();
  const activeFields = revision.fields.filter((f) => f.lifecycle === 'active');
  const activeEntities = revision.entities.filter(
    (e) => e.lifecycle === 'active',
  );
  for (const b of revision.quantityEntries ?? []) {
    const entity = (id: string) =>
      activeEntities.find((e) => e.entityId === id);
    const field = (entityId: string, id: string) =>
      activeFields.find(
        (f) => f.entity.targetId === entityId && f.fieldId === id,
      );
    const numeric = (entityId: string, id: string) => {
      const type = field(entityId, id)?.fieldType;
      return type?.kind === 'exactDecimalFieldType' ||
        type?.kind === 'quantityFieldType'
        ? type
        : undefined;
    };
    const text = (entityId: string, id: string) => {
      const t = field(entityId, id)?.fieldType;
      return t?.kind === 'textFieldType' ? t.maximumLength : 0;
    };
    const relation = (
      source: string,
      id: string,
      target: string,
      required: boolean,
    ) =>
      revision.relations.some(
        (r) =>
          r.lifecycle === 'active' &&
          r.sourceEntity.targetId === source &&
          r.relationId === id &&
          r.targetEntity.targetId === target &&
          r.required === required &&
          r.ownership === 'reference' &&
          r.cardinality === 'manyToOne',
      );
    const read = (
      role: { entityId: string; queryId: string },
      ids: string[],
    ) => {
      const q = revision.queries.find(
        (q) => q.lifecycle === 'active' && q.queryId === role.queryId,
      );
      return (
        q?.sourceEntity.targetId === role.entityId &&
        q.queryType === 'list' &&
        q.tier === 'q0' &&
        q.filter.kind === 'booleanPredicate' &&
        q.filter.value &&
        !('readModel' in q && q.readModel) &&
        ids.every((id) => q.selections.some((s) => s.field.targetId === id))
      );
    };
    const u = b.unit,
      c = b.conversion,
      o = b.owner;
    for (const [id, roles] of [
      [u.entityId, u],
      [c.entityId, { ...c, unit: u.entityId, owner: o?.entityId ?? null }],
    ] as const) {
      const pinned = canonicalize(roles);
      if (catalogues.has(id) && catalogues.get(id) !== pinned) return b.fieldId;
      catalogues.set(id, pinned);
    }
    const dest = numeric(b.entityId, b.fieldId);
    const codeLength = text(u.entityId, u.codeId);
    if (
      !dest ||
      !numeric(b.entityId, b.enteredFieldId) ||
      !codeLength ||
      text(b.entityId, b.enteredCodeId) < codeLength ||
      text(b.entityId, b.baseCodeId) < codeLength ||
      entity(b.entityId)?.companyOwnership !== 'entityOwned' ||
      entity(c.entityId)?.companyOwnership !== 'entityOwned' ||
      entity(u.entityId)?.companyOwnership !== 'tenantShared' ||
      !text(u.entityId, u.labelId) ||
      field(u.entityId, u.placesId)?.fieldType.kind !== 'integerFieldType' ||
      field(u.entityId, u.codeId)?.businessKey !==
        'tenantEnvironmentCaseInsensitiveUnique' ||
      !revision.createOnlyFields?.some(
        (f) => f.entityId === u.entityId && f.fieldId === u.codeId,
      ) ||
      !read(u, [u.codeId, u.placesId, u.labelId]) ||
      !read(c, [c.numeratorId, c.denominatorId]) ||
      c.fromRelationId === c.toRelationId ||
      c.numeratorId === c.denominatorId ||
      !relation(c.entityId, c.fromRelationId, u.entityId, true) ||
      !relation(c.entityId, c.toRelationId, u.entityId, true) ||
      [c.numeratorId, c.denominatorId].some(
        (id) => numeric(c.entityId, id)?.scale !== 0,
      ) ||
      !(o || b.fixed) ||
      (dest.kind === 'quantityFieldType' &&
        b.fixed?.unitId !== dest.baseUnit.targetId) ||
      Boolean(o) !== Boolean(c.ownerRelationId) ||
      (o &&
        (!entity(o.entityId) ||
          !relation(b.entityId, o.relationId, o.entityId, true) ||
          !relation(c.entityId, c.ownerRelationId!, o.entityId, false) ||
          !read(o, [o.baseCodeId]) ||
          !text(o.entityId, o.baseCodeId))) ||
      new Set([b.entityId, u.entityId, c.entityId, ...(o ? [o.entityId] : [])])
        .size !== (o ? 4 : 3)
    )
      return b.fieldId;
    const group = [
      b.fieldId,
      b.enteredFieldId,
      b.enteredCodeId,
      ...quantityOutputs(b),
    ];
    for (const id of group) {
      const f = field(b.entityId, id);
      if (
        !f ||
        assigned.has(id) ||
        f.numbering ||
        f.storageEvolution ||
        (id !== b.fieldId && f.presence !== 'optional') ||
        f.defaultValue != null ||
        revision.derivedDecimals?.some((d) => d.fieldId === id) ||
        revision.createOnlyFields?.some((d) => d.fieldId === id)
      )
        return id;
      assigned.add(id);
    }
    if (
      Object.entries(b.evidence).some(
        ([role, id]) =>
          text(b.entityId, id) <
          (role === 'numerator' || role === 'denominator'
            ? 38
            : role === 'basePlaces' || role === 'enteredPlaces'
              ? 2
              : role === 'revision'
                ? 16
                : role === 'direction'
                  ? 8
                  : 36),
      )
    )
      return b.fieldId;
    const touches = (value: unknown) =>
      JSON.stringify(value ?? null).includes(JSON.stringify(b.fieldId));
    if (
      o &&
      [
        revision.rollups,
        revision.derivedDecimals,
        revision.derivedTotals,
        revision.formulaRules,
        revision.queries.filter((q) => q.queryType === 'aggregate'),
        revision.surfaces.filter((s) => 'report' in s || 'measure' in s),
      ].some(touches)
    )
      return b.fieldId;
    const protectedEntities = new Set([b.entityId, c.entityId, u.entityId]);
    if (
      revision.operations.some(
        (op) =>
          op.lifecycle === 'active' &&
          op.effect.kind === 'registeredCapabilityEffect' &&
          revision.queries.some(
            (q) =>
              q.queryId === op.readBack.targetId &&
              protectedEntities.has(q.sourceEntity.targetId),
          ),
      )
    )
      return b.fieldId;
  }
}

/** Compare pins in both directions. Removing the interpreter's binding is as
 * unsafe as adding one without a declaration. */
export function quantityCatalogProblem(
  revision: VersionedNormalizedApplicationPackage,
  payload: unknown,
): boolean {
  const entries = quantityEntries(revision);
  const operations =
    (
      payload as {
        operations?: {
          operationId: string;
          inputContract?: {
            quantityEntries?: QuantityEntry[];
            writableFieldIds: string[];
            fields: {
              fieldId: string;
              bounds: { precision: number | null; scale: number | null };
            }[];
          };
        }[];
      } | null
    )?.operations ?? [];
  if (!entries.length)
    return operations.some(
      (op) =>
        op.inputContract && Object.hasOwn(op.inputContract, 'quantityEntries'),
    );
  if (invalidQuantityEntry(revision)) return true;
  for (const op of revision.operations) {
    const pins = operations.find(
      (o) => o.operationId === op.operationId,
    )?.inputContract;
    const applies =
      op.effect.kind === 'createRecordEffect' ||
      op.effect.kind === 'updateRecordEffect' ||
      op.effect.kind === 'restoreRecordEffect';
    const expected =
      applies && 'entity' in op.effect
        ? quantityEntriesFor(revision, op.effect.entity.targetId)
        : [];
    if (
      canonicalize(pins?.quantityEntries ?? null) !==
      canonicalize(expected.length ? expected : null)
    )
      return true;
    if (!pins || !applies || op.effect.kind === 'restoreRecordEffect') continue;
    for (const b of expected) {
      if (!('entity' in op.effect) || b.entityId !== op.effect.entity.targetId)
        continue;
      if (
        quantityOutputs(b).some((id) => pins.writableFieldIds.includes(id)) ||
        [b.enteredCodeId, b.enteredFieldId, b.fieldId].some(
          (id) => !pins.writableFieldIds.includes(id),
        )
      )
        return true;
      const type = revision.fields.find(
        (f) => f.fieldId === b.fieldId,
      )?.fieldType;
      const bounds = pins.fields.find((f) => f.fieldId === b.fieldId)?.bounds;
      if (
        !type ||
        !('scale' in type) ||
        type.precision !== bounds?.precision ||
        type.scale !== bounds.scale
      )
        return true;
    }
  }
  return operations.some(
    (op) =>
      op.inputContract?.quantityEntries &&
      !revision.operations.some((o) => o.operationId === op.operationId),
  );
}
