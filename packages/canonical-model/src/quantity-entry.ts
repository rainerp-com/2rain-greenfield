import { mustBeGiven } from './older-may-lack.js';
import { currencyBindingOf, derivedOperandIds } from './line-totals.js';
import { canonicalize } from './canonicalize.js';
import type { QuantityEntry } from './quantity-entry-schema.js';
export * from './quantity-entry-schema.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import stockRoute from './inventory-legacy-routes.json' with { type: 'json' };

export function quantityOutputs(entry: QuantityEntry) {
  return [
    entry.baseCodeId,
    ...Object.values(entry.evidence),
    ...(entry.price ? [entry.price.fieldId] : []),
  ];
}

type Revision = VersionedNormalizedApplicationPackage;
/**
 * INVENTORY-FOR-CUSTOM-APPS-1: the one way a measured line may feed stock.
 * The stock engine receives the stored base quantity in the base code its
 * item owns, and an actual cost only as the server-written cost per base
 * unit. No other member of the group may appear in the block. Only a receipt
 * reads a measured line directly: lines that take stock are copied onto a
 * slip, which holds the converted figures only. `convertedOutput` in
 * document-posting.ts relaxes "required role, required field" for exactly
 * these outputs and relies on this check refusing every other block.
 */
function stockConsumer(
  revision: Revision,
  entry: QuantityEntry,
  operation: Revision['operations'][number],
  group: ReadonlySet<string>,
): boolean {
  const block = (operation as { documentPosting?: unknown }).documentPosting;
  if (typeof block !== 'object' || block === null) return false;
  const b = block as {
    engine?: unknown;
    effect?: unknown;
    costing?: unknown;
    lines?: { relation?: unknown };
    roles?: Record<string, unknown>;
  };
  const roles = b.roles ?? {};
  const namespace = entry.entityId.split(':')[0];
  const parent = revision.relations.find(
    (r) => r.relationId === b.lines?.relation,
  );
  const named = new Set(
    [...group].filter((id) =>
      JSON.stringify(block).includes(JSON.stringify(id)),
    ),
  );
  const allowed = new Set([
    entry.fieldId,
    entry.baseCodeId,
    ...(entry.price ? [entry.price.fieldId] : []),
  ]);
  const priced = b.costing === 'actual';
  return (
    operation.lifecycle === 'active' &&
    b.engine === stockRoute.capabilityId &&
    b.effect === 'receive' &&
    parent?.sourceEntity.targetId === entry.entityId &&
    roles.quantity === entry.fieldId &&
    roles.unit === entry.baseCodeId &&
    entry.owner !== undefined &&
    entry.owner.entityId === namespace + ':entity.item' &&
    entry.owner.baseCodeId === namespace + ':field.item_base_unit' &&
    roles.item === entry.owner.relationId &&
    // A cost per entered unit is never a stock cost.
    priced === (entry.price !== undefined) &&
    (!priced || roles.unitCost === entry.price?.fieldId) &&
    [...named].every((id) => allowed.has(id)) &&
    JSON.stringify(roles).split(JSON.stringify(entry.fieldId)).length === 2 &&
    JSON.stringify(roles).split(JSON.stringify(entry.baseCodeId)).length === 2
  );
}
/**
 * STOCK-DIMENSIONS-1: the one way a measured line may feed "Lines take
 * stock". The draft step copies the host line's quantity and unit onto the
 * slip, so it may read only the converted stock quantity and the base code
 * its item owns; never what the person entered.
 */
function lineStockConsumer(
  entry: QuantityEntry,
  operation: Revision['operations'][number],
  group: ReadonlySet<string>,
): boolean {
  const binding = (operation as { lineStock?: unknown }).lineStock;
  if (typeof binding !== 'object' || binding === null) return false;
  const host = (binding as { host?: Record<string, unknown> }).host ?? {};
  const allowed = new Set([entry.fieldId, entry.baseCodeId]);
  return (
    operation.lifecycle === 'active' &&
    host.lineEntity === entry.entityId &&
    host.quantity === entry.fieldId &&
    host.unit === entry.baseCodeId &&
    entry.owner !== undefined &&
    host.item === entry.owner.relationId &&
    [...group].every(
      (id) =>
        allowed.has(id) ||
        !JSON.stringify(binding).includes(JSON.stringify(id)),
    )
  );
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
  const entries = revision.quantityEntries ?? [];
  const targets = new Set(entries.map((b) => b.entityId));
  const activeFields = revision.fields.filter((f) => f.lifecycle === 'active');
  const activeEntities = revision.entities.filter(
    (e) => e.lifecycle === 'active',
  );
  for (const b of entries) {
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
      parentAllowed = false,
    ) =>
      revision.relations.some(
        (r) =>
          r.lifecycle === 'active' &&
          r.sourceEntity.targetId === source &&
          r.relationId === id &&
          r.targetEntity.targetId === target &&
          r.required === required &&
          (r.ownership === 'reference' ||
            (parentAllowed && r.ownership === 'parentScopedChild')) &&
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
        revision.permissions.some(
          (p) =>
            p.permissionId === q.permission.targetId &&
            p.lifecycle === 'active',
        ) &&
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
    if (
      [u, c, ...(o ? [o] : [])].some((role) =>
        activeFields.some(
          (f) =>
            f.entity.targetId === role.entityId &&
            (f.classification === 'restricted' ||
              f.classification === 'confidential') &&
            Object.values(role).includes(f.fieldId),
        ),
      )
    )
      return b.fieldId;
    const dest = numeric(b.entityId, b.fieldId);
    const codeLength = text(u.entityId, u.codeId);
    if (
      !dest ||
      targets.has(u.entityId) ||
      targets.has(c.entityId) ||
      (o && targets.has(o.entityId)) ||
      [u.codeId, u.labelId, u.placesId].some(
        (id) => field(u.entityId, id)?.presence !== 'required',
      ) ||
      u.codeId === u.labelId ||
      (b.fixed &&
        !revision.capabilityRequirements.some(
          (r) => r.capabilityId === b.fixed!.unitId,
        )) ||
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
          !relation(b.entityId, o.relationId, o.entityId, true, true) ||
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
      ...(b.price ? [b.price.enteredFieldId] : []),
    ];
    if (b.price) {
      const money = (id: string) => {
        const f = field(b.entityId, id);
        return (
          f?.fieldType.kind !== 'exactDecimalFieldType' ||
          currencyBindingOf(revision, f) !== null
        );
      };
      if (
        b.price.enteredFieldId === b.price.fieldId ||
        money(b.price.enteredFieldId) ||
        money(b.price.fieldId) ||
        // The basis exists only for the stock cost it feeds.
        !revision.operations.some(
          (op) =>
            (op.documentPosting as { roles?: { unitCost?: unknown } })?.roles
              ?.unitCost === b.price!.fieldId,
        )
      )
        return b.fieldId;
    }
    if (
      !revision.queries.some(
        (q) =>
          q.queryType === 'get' &&
          q.lifecycle === 'active' &&
          q.tier === 'q0' &&
          q.sourceEntity.targetId === b.entityId &&
          q.filter.kind === 'booleanPredicate' &&
          q.filter.value &&
          group.every((id) =>
            q.selections.some((s) => s.field.targetId === id),
          ),
      )
    )
      return b.fieldId;
    for (const id of group) {
      const f = field(b.entityId, id);
      if (
        !f ||
        assigned.has(id) ||
        !['internal', 'public'].includes(f.classification) ||
        revision.rollups?.some((r) => r.fieldId === id) ||
        revision.derivedTotals?.some((r) => r.fieldId === id) ||
        f.numbering ||
        f.storageEvolution ||
        (id !== b.fieldId && (f?.presence !== 'optional' || mustBeGiven(f))) ||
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
        revision.surfaces.filter((s) => {
          const body = s.report?.body ?? s.measure?.body;
          if (!body || !touches(body)) return false;
          const operands = body.operands.filter(
            (operand) => operand.fieldId === b.fieldId,
          );
          return (
            !operands.length ||
            operands.some(
              (operand) =>
                !body.dimensions.some(
                  (d) =>
                    d.fieldId === b.baseCodeId &&
                    canonicalize('via' in d ? (d.via ?? []) : []) ===
                      canonicalize('via' in operand ? (operand.via ?? []) : []),
                ),
            )
          );
        }),
      ].some(touches)
    )
      return b.fieldId;
    // Until an entered-price basis is declared, a converted input cannot feed
    // an amount, including through an intermediate decimal or line rollup.
    const quantities = new Set<string>([b.fieldId, b.enteredFieldId]);
    const computations = [
      ...(revision.derivedDecimals ?? []),
      ...(revision.derivedTotals ?? []),
      ...(revision.rollups ?? []),
    ].map((c) => ({
      target: c.fieldId,
      operands:
        'expression' in c
          ? [...derivedOperandIds(c.expression)]
          : [c.aggregandFieldId],
    }));
    let size: number;
    do {
      size = quantities.size;
      for (const { target, operands } of computations)
        if (operands.some((id) => id !== undefined && quantities.has(id)))
          quantities.add(target);
    } while (size !== quantities.size);
    if (
      activeFields.some(
        (f) =>
          quantities.has(f.fieldId) && currencyBindingOf(revision, f) !== null,
      )
    )
      return b.fieldId;
    const protectedEntities = new Set([b.entityId, c.entityId, u.entityId]);
    const namesGroup = (value: unknown) =>
      [...group, ...quantities].some((id) =>
        JSON.stringify(value ?? null).includes(JSON.stringify(id)),
      );
    if (
      namesGroup(revision.resolvedValues) ||
      namesGroup(revision.billingPlans) ||
      namesGroup(revision.documentTaxes) ||
      namesGroup(revision.openItems) ||
      namesGroup(revision.openItemApplications) ||
      revision.operations.some(
        (op) =>
          namesGroup(op.documentPosting) &&
          !stockConsumer(revision, b, op, new Set([...group, ...quantities])),
      ) ||
      revision.operations.some(
        (op) =>
          namesGroup((op as { lineStock?: unknown }).lineStock) &&
          !lineStockConsumer(b, op, new Set([...group, ...quantities])),
      ) ||
      revision.entities.some((e) => namesGroup(e.reportSource?.amounts))
    )
      return b.fieldId;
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
  queryPayload: unknown,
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
  const queries = (
    queryPayload as {
      queries?: {
        queryId: string;
        sourceEntityId: string;
        permissionId: string;
        lifecycle: string;
        tier: string;
        queryType: string;
        readModel?: unknown;
        filter: unknown;
        selections: { fieldId: string }[];
      }[];
    } | null
  )?.queries;
  for (const b of entries) {
    for (const role of [b.unit, b.conversion, ...(b.owner ? [b.owner] : [])]) {
      const authored = revision.queries.find((q) => q.queryId === role.queryId);
      const matches = queries?.filter((q) => q.queryId === role.queryId);
      const actual = matches?.[0];
      if (
        !authored ||
        authored.queryType !== 'list' ||
        !actual ||
        !Array.isArray(actual.selections) ||
        matches?.length !== 1 ||
        actual.sourceEntityId !== role.entityId ||
        actual.permissionId !== authored.permission.targetId ||
        actual.lifecycle !== 'active' ||
        actual.tier !== 'q0' ||
        actual.queryType !== 'list' ||
        actual.readModel ||
        canonicalize(actual.filter) !== canonicalize(authored.filter) ||
        canonicalize(actual.selections.map((s) => s.fieldId)) !==
          canonicalize(authored.selections.map((s) => s.field.targetId))
      )
        return true;
    }
  }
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
