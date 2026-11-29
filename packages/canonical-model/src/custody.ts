import { z } from 'zod';
import { canonicalize } from './canonicalize.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

export const CUSTODY_OPERATION_READER = 17;
export const CUSTODY_CAPABILITY = 'northstar.custody:capability.record';
const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const operand = z.strictObject({ relationId: id, queryId: id });
export const CustodyBinding = z.strictObject({
  bindingVersion: z.literal('custody/v1'),
  action: z.enum(['issue', 'return', 'forfeit']),
  direction: z.enum(['out', 'in']),
  // The operation targets one record or one line. Its parent, if any,
  // supplies the document identity and is checked under its own get grant.
  recordQueryId: id,
  parent: operand.optional(),
  eligibleState: z.strictObject({ fieldId: id, value: id }),
  holder: operand,
  obligor: operand,
  kind: operand,
  lot: operand.optional(),
  quantityFieldId: id,
  effectiveFieldId: id,
  reasonFieldId: id.optional(),
  countUnitFieldId: id,
  position: z.strictObject({
    entityId: id,
    queryId: id,
    listQueryId: id,
    holderRelationId: id,
    kindRelationId: id,
    directionFieldId: id,
  }),
  event: z.strictObject({
    entityId: id,
    positionRelationId: id,
    deltaFieldId: id,
    actionFieldId: id,
    dateFieldId: id,
    actorFieldId: id,
    sourceFieldId: id,
    lineFieldId: id,
    lotFieldId: id,
  }),
  aggregateFieldId: id,
  parentLock: z.literal('forNoKeyUpdate'),
  maximumLines: z.int().min(2).max(100000),
});
export type CustodyBinding = z.infer<typeof CustodyBinding>;

/** The completed writer contract consumed by aggregate admission. */
export function declaredAggregateWrite(
  operation: Extract<
    VersionedNormalizedApplicationPackage,
    { languageVersion: 'v6' }
  >['operations'][number],
) {
  const binding = operation.custody;
  if (
    !binding ||
    binding.parentLock !== 'forNoKeyUpdate' ||
    operation.effect.kind !== 'registeredCapabilityEffect' ||
    operation.effect.capability.targetId !== CUSTODY_CAPABILITY
  )
    return undefined;
  return {
    parentEntityId: binding.position.entityId,
    childEntityId: binding.event.entityId,
    relationId: binding.event.positionRelationId,
    maximumLines: binding.maximumLines,
  };
}

const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function terms(v: unknown) {
  if (!record(v) || !Array.isArray(v.operations)) return [];
  return v.operations
    .filter(record)
    .filter((op) => Object.hasOwn(op, 'custody'))
    .map((op) => [op.operationId, op.custody]);
}
export function declaresCustody(v: unknown) {
  return terms(v).length > 0;
}

export function confirmedFactEntities(definition: unknown): Set<string> {
  const result = new Set<string>();
  for (const [, binding] of terms(definition)) {
    const checked = CustodyBinding.parse(binding);
    result.add(checked.position.entityId);
    result.add(checked.event.entityId);
  }
  return result;
}

export function custodyStorageMatches(
  definition: unknown,
  storage: unknown,
): boolean {
  const expected = confirmedFactEntities(definition);
  const actual =
    record(storage) && Array.isArray(storage.entities)
      ? storage.entities
          .filter(record)
          .filter((e) => e.confirmedFact === true)
          .map((e) => e.entityId)
      : [];
  return (
    actual.length === expected.size &&
    actual.every((id) => typeof id === 'string' && expected.has(id))
  );
}

export function custodyCatalogMatches(
  definition: VersionedNormalizedApplicationPackage,
  catalog: unknown,
) {
  if (!declaresCustody(definition) && !declaresCustody(catalog)) return true;
  return (
    canonicalize(terms(definition)) === canonicalize(terms(catalog)) &&
    !custodyDeclarationProblem(definition)
  );
}

export function custodyDeclarationProblem(
  definition: VersionedNormalizedApplicationPackage,
): string | undefined {
  if (definition.languageVersion !== 'v6') return;
  const { entities, operations, fields, queries, relations } = definition;
  const factMappings = new Map<string, string>();
  const get = (queryId: string) =>
    queries
      .filter((q) => 'selections' in q)
      .find(
        (q) =>
          q.queryId === queryId &&
          q.lifecycle === 'active' &&
          q.tier === 'q0' &&
          q.queryType === 'get' &&
          !('readModel' in q && q.readModel),
      );
  const relation = (relationId: string) =>
    relations.find(
      (r) => r.relationId === relationId && r.lifecycle === 'active',
    );
  const field = (entityId: string, fieldId: string) =>
    fields.find(
      (f) =>
        f.fieldId === fieldId &&
        f.entity.targetId === entityId &&
        f.lifecycle === 'active',
    );
  const owned = (entityId: string) =>
    entities.some(
      (e) =>
        e.entityId === entityId &&
        e.lifecycle === 'active' &&
        'companyOwnership' in e &&
        e.companyOwnership === 'entityOwned',
    );
  for (const op of operations) {
    const b = op.custody;
    const capability =
      op.effect.kind === 'registeredCapabilityEffect' &&
      op.effect.capability.targetId === CUSTODY_CAPABILITY;
    if (!b && !capability) continue;
    if (
      !b ||
      !capability ||
      op.confirmation !== 'humanRequired' ||
      op.tier !== 'o1' ||
      op.readBack.targetId !== b.recordQueryId
    )
      return op.operationId;
    const input = get(b.recordQueryId)?.sourceEntity.targetId;
    const parent = b.parent && relation(b.parent.relationId);
    if (
      !input ||
      !owned(input) ||
      !definition.permissions.some(
        (permission) =>
          permission.permissionId === op.permission.targetId &&
          permission.resource.targetId === input,
      ) ||
      (b.parent &&
        (!parent ||
          parent.ownership !== 'parentScopedChild' ||
          parent.sourceEntity.targetId !== input ||
          !owned(parent.targetEntity.targetId) ||
          get(b.parent.queryId)?.sourceEntity.targetId !==
            parent.targetEntity.targetId))
    )
      return op.operationId;
    const header = parent?.targetEntity.targetId ?? input;
    const selected = (entityId: string, fieldId: string) =>
      [b.recordQueryId, b.parent?.queryId].some((q) => {
        const query = q && get(q);
        return (
          query &&
          query.sourceEntity.targetId === entityId &&
          query.selections.some((s) => s.field.targetId === fieldId)
        );
      });
    const fromInput = (role: z.infer<typeof operand>) => {
      const r = relation(role.relationId);
      return r &&
        [input, header].includes(r.sourceEntity.targetId) &&
        get(role.queryId)?.sourceEntity.targetId === r.targetEntity.targetId
        ? r.targetEntity.targetId
        : undefined;
    };
    const party = fromInput(b.holder),
      kind = fromInput(b.kind);
    const date = (entityId: string, fieldId: string) =>
      definition.dateTimeFields?.some(
        (d) => d.entityId === entityId && d.fieldId === fieldId,
      );
    const matches = (entityId: string, fieldId: string, type: string) =>
      field(entityId, fieldId)?.fieldType.kind === type;
    const edge = (relationId: string, source: string, target: string) => {
      const r = relation(relationId);
      return (
        r?.sourceEntity.targetId === source &&
        r.targetEntity.targetId === target
      );
    };
    const { event, position } = b;
    // All sources of one event stream must publish the same signed field
    // through the same parent link. Otherwise a return could disappear from
    // the issuing source's displayed total.
    const mapping = canonicalize({
      event,
      position,
      aggregateFieldId: b.aggregateFieldId,
      maximumLines: b.maximumLines,
    });
    for (const id of [event.entityId, position.entityId]) {
      if (factMappings.has(id) && factMappings.get(id) !== mapping)
        return op.operationId;
      factMappings.set(id, mapping);
    }
    const delta = field(event.entityId, event.deltaFieldId)?.fieldType;
    if (
      delta?.kind !== 'exactDecimalFieldType' ||
      delta.scale !== 0 ||
      !party ||
      !kind ||
      fromInput(b.obligor) !== party ||
      (b.action === 'issue'
        ? b.lot !== undefined
        : !b.lot || fromInput(b.lot) !== event.entityId) ||
      (b.action === 'forfeit' && !b.reasonFieldId) ||
      !owned(event.entityId) ||
      !owned(position.entityId) ||
      get(position.queryId)?.sourceEntity.targetId !== position.entityId ||
      !queries.some(
        (q) =>
          q.queryId === position.listQueryId &&
          q.lifecycle === 'active' &&
          q.queryType === 'list' &&
          q.tier === 'q0' &&
          !('readModel' in q && q.readModel) &&
          q.sourceEntity.targetId === position.entityId &&
          q.filter.kind === 'booleanPredicate' &&
          q.filter.value === true,
      ) ||
      event.entityId === position.entityId ||
      !edge(event.positionRelationId, event.entityId, position.entityId) ||
      !edge(position.holderRelationId, position.entityId, party) ||
      !edge(position.kindRelationId, position.entityId, kind) ||
      !matches(position.entityId, position.directionFieldId, 'textFieldType') ||
      !matches(kind, b.countUnitFieldId, 'textFieldType') ||
      !get(b.kind.queryId)?.selections.some(
        (s) => s.field.targetId === b.countUnitFieldId,
      ) ||
      !date(input, b.effectiveFieldId) ||
      !selected(input, b.effectiveFieldId) ||
      !date(event.entityId, event.dateFieldId) ||
      !selected(input, b.quantityFieldId) ||
      !selected(header, b.eligibleState.fieldId) ||
      !matches(input, b.quantityFieldId, 'integerFieldType') ||
      (b.reasonFieldId &&
        (!matches(input, b.reasonFieldId, 'textFieldType') ||
          !selected(input, b.reasonFieldId))) ||
      !definition.stateMachines?.some(
        (m) =>
          m.lifecycle === 'active' &&
          m.entity.targetId === header &&
          m.stateField.fieldId === b.eligibleState.fieldId &&
          m.states.some((s) => s.stateId === b.eligibleState.value),
      )
    )
      return op.operationId;
    const labels = [
      event.actionFieldId,
      event.actorFieldId,
      event.sourceFieldId,
      event.lineFieldId,
      event.lotFieldId,
    ];
    if (
      new Set(labels).size !== labels.length ||
      !labels.every((f) => matches(event.entityId, f, 'textFieldType')) ||
      !definition.rollups?.some(
        (r) =>
          r.fieldId === b.aggregateFieldId &&
          r.entityId === position.entityId &&
          r.relationId === event.positionRelationId &&
          r.aggregandFieldId === event.deltaFieldId &&
          r.operator === 'sum' &&
          !('filter' in r) &&
          !('window' in r) &&
          r.materialize === 'onRead' &&
          r.maximumLines === b.maximumLines,
      )
    )
      return op.operationId;
    // A generated fact or position cannot also be the target of a generic
    // create, edit, transition, archive or restore (including template steps).
    if (
      operations.some(
        (o) =>
          o.lifecycle === 'active' &&
          'entity' in o.effect &&
          [event.entityId, position.entityId].includes(
            o.effect.entity.targetId,
          ),
      )
    )
      return op.operationId;
  }
  return;
}
