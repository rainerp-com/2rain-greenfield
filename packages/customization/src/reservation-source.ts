import {
  payRatePermissionIds,
  LINE_STOCK_DRAFT_CAPABILITY,
  LineStockBinding,
  itemFlowsOf,
  stockSettlementRead,
} from '@north-star/canonical-model';
import { isTenantId } from './apply/shared.js';

/**
 * BUILDER-RESERVE-SOURCE-1: which released outgoing orders could hold stock
 * for their lines, and with exactly which line fields. A reservation may
 * only hold what the order already plans and already takes: the source is
 * the released "Lines take stock" binding (`lineStock/v1`) on a company-owned
 * record type the owner built, agreeing field for field with that record's
 * demand flow, which counts what is still open after confirmed issues.
 *
 * This reads a release; it declares nothing. The fulfillment engine still
 * reserves only against the supplied sales order lines: its reserve route
 * resolves `fulfillmentBinding(storage)` without roles, so no released
 * declaration can yet name an owner-built order line as the reservation's
 * order line. A resolved source names the record, line table, line link and
 * fields that such a binding would have to carry.
 *
 * The release is authoritative. A choice that names a different item link,
 * quantity, unit or location from the released one is refused, never
 * replaced, and an omitted field takes the released value.
 */
type Row = Record<string, unknown>;
const record = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown, key: string): Row[] =>
  record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const targetOf = (value: unknown): string | undefined =>
  record(value) && typeof value.targetId === 'string'
    ? value.targetId
    : typeof value === 'string'
      ? value
      : undefined;
// Authored rows omit `lifecycle`; normalized rows say `active`.
const live = (row: Row | undefined): row is Row =>
  row !== undefined && (row.lifecycle ?? 'active') === 'active';
const namespaceOfId = (id: string) => id.split(':')[0] ?? '';

export interface ReservationSource {
  /** The Take draft operation that carries the released binding. */
  readonly operationId: string;
  readonly recordType: string;
  readonly recordLabel: string;
  readonly lineEntity: string;
  /** The lines' parent relation (line -> record). */
  readonly lines: string;
  /** Line -> Item. */
  readonly item: string;
  readonly quantity: string;
  readonly unit?: string;
  readonly location: {
    readonly on: 'line' | 'header';
    readonly relation: string;
  };
  /** The confirmed issue that reduces what is still open. */
  readonly issueOperation: string;
  /** The demand flow's figure and the record states in which lines count. */
  readonly demand: {
    readonly figureId: string;
    readonly stateField: string;
    readonly states: readonly string[];
  };
}

export interface ReservationSourceChoice {
  /** The lines' parent relation of the released order. */
  readonly lines: string;
  readonly item?: string;
  readonly quantity?: string;
  readonly unit?: string;
  readonly location?: { readonly on: 'line' | 'header'; readonly link: string };
}

/**
 * Who is choosing. Without `readableEntities` this is authoring mode: a
 * source needs only a declared, active read permission on the record and on
 * its lines. That proves the release can grant reading; it does not prove
 * that any person holds the grant. A caller acting for a person passes the
 * entity IDs that person may read; a source whose record or lines are
 * missing from that list is withheld from selection and refused on
 * resolution. The list narrows, never widens: declared permissions are
 * still required.
 */
export interface ReservationSourceAccess {
  readonly readableEntities?: readonly string[];
}

export const RESERVATION_SOURCE_SENTENCES = Object.freeze({
  operation: 'The stock button of these lines is not released.',
  scope: 'Only a company-owned record type you built can hold stock.',
  lines: 'The lines must belong to this record type.',
  item: 'The line link must point to an Item.',
  quantity: 'The quantity must be a number field on the lines.',
  unit: 'The unit must be a text or choice field on the lines.',
  location: 'Stock must come from a Location on the lines or the record.',
  issue:
    'The released stock button must take and return stock for this order and its lines.',
  readable: 'People need read access to the record and its lines.',
  withheld: 'You need read access to this record and its lines to choose it.',
  demand:
    'Plan these lines as outgoing demand, less what the stock button has taken.',
  missing: 'Choose lines of a released order that plans and takes stock.',
  changed: 'Keep the released choice for these lines:',
});

function unique(list: readonly Row[], key: string, id: string) {
  const found = list.filter((row) => row[key] === id);
  return found.length === 1 ? found[0] : undefined;
}

function readable(release: unknown, entityId: string) {
  // LABOUR-COST-2: seeing pay rates is not reading the record type.
  const payRates = payRatePermissionIds(release);
  return rows(release, 'permissions').some(
    (p) =>
      live(p) &&
      p.action === 'read' &&
      !payRates.has(String(p.permissionId)) &&
      targetOf(p.resource) === entityId,
  );
}

/**
 * Why one released binding cannot be a reservation source, or null. Private:
 * `binding` is always the parsed `lineStock` of the live operation
 * `operationId` in this same release (see `bindings`), never a caller's copy.
 */
function sourceProblem(
  release: unknown,
  operationId: string,
  binding: LineStockBinding,
  access: ReservationSourceAccess,
): string | null {
  const S = RESERVATION_SOURCE_SENTENCES;
  const operations = rows(release, 'operations');
  const entities = rows(release, 'entities');
  const relations = rows(release, 'relations');
  const fields = rows(release, 'fields');
  const { host } = binding;
  const ns = namespaceOfId(host.entity);
  const take = unique(operations, 'operationId', operationId);
  if (
    !live(take) ||
    !record(take.effect) ||
    targetOf(take.effect.capability) !== LINE_STOCK_DRAFT_CAPABILITY
  )
    return S.operation;
  const owner = unique(entities, 'entityId', host.entity);
  if (
    !live(owner) ||
    !isTenantId(host.entity) ||
    owner.companyOwnership !== 'entityOwned'
  )
    return S.scope;
  const parent = unique(relations, 'relationId', host.lines);
  if (
    !live(parent) ||
    !live(unique(entities, 'entityId', host.lineEntity)) ||
    namespaceOfId(host.lineEntity) !== ns ||
    parent.ownership !== 'parentScopedChild' ||
    targetOf(parent.sourceEntity) !== host.lineEntity ||
    targetOf(parent.targetEntity) !== host.entity
  )
    return S.lines;
  const points = (relationId: string, source: string, targetId: string) => {
    const edge = unique(relations, 'relationId', relationId);
    return (
      live(edge) &&
      edge.ownership === 'reference' &&
      edge.cardinality === 'manyToOne' &&
      targetOf(edge.sourceEntity) === source &&
      targetOf(edge.targetEntity) === targetId
    );
  };
  const link = (relationId: string, source: string, family: string) =>
    points(relationId, source, `${ns}:entity.${family}`);
  if (!link(host.item, host.lineEntity, 'item')) return S.item;
  const lineField = (fieldId: string, keep: (type: Row) => boolean) => {
    const field = unique(fields, 'fieldId', fieldId);
    return (
      live(field) &&
      targetOf(field.entity) === host.lineEntity &&
      keep(record(field.fieldType) ? field.fieldType : {})
    );
  };
  if (
    !lineField(
      host.quantity,
      (type) =>
        type.kind === 'integerFieldType' ||
        (type.kind === 'exactDecimalFieldType' && Number(type.scale) <= 9),
    )
  )
    return S.quantity;
  if (
    host.unit !== undefined &&
    !lineField(
      host.unit,
      (type) => type.kind === 'textFieldType' || type.kind === 'enumFieldType',
    )
  )
    return S.unit;
  if (
    !link(
      host.location.relation,
      host.location.on === 'line' ? host.lineEntity : host.entity,
      'location',
    )
  )
    return S.location;
  // The issue and return the draft settles against (the reader the demand
  // flow's settlement uses), and their links back to this order and its lines.
  const settled = stockSettlementRead(release, operationId);
  const slipLines = settled
    ? unique(relations, 'relationId', settled.lineParentRelationId)
    : undefined;
  const slipLine = targetOf(slipLines?.sourceEntity);
  if (
    !settled ||
    settled.direction !== 'demand' ||
    settled.slipHostRelationId !== binding.slip.host ||
    !live(slipLines) ||
    slipLines.ownership !== 'parentScopedChild' ||
    targetOf(slipLines.targetEntity) !== settled.slipEntityId ||
    slipLine === undefined ||
    !points(binding.slip.host, settled.slipEntityId, host.entity) ||
    !points(binding.slip.hostLine, slipLine, host.lineEntity) ||
    !points(binding.return.host, settled.returnEntityId, host.entity) ||
    (settled.returnLine !== undefined &&
      !points(
        settled.returnLine.originalLineRelationId,
        settled.returnLine.entityId,
        slipLine,
      ))
  )
    return S.issue;
  if (!readable(release, host.entity) || !readable(release, host.lineEntity))
    return S.readable;
  const actor = access.readableEntities;
  if (
    actor !== undefined &&
    (!actor.includes(host.entity) || !actor.includes(host.lineEntity))
  )
    return S.withheld;
  const demand = itemFlowsOf(release).filter(
    (flow) =>
      flow.direction === 'demand' && flow.parentRelationId === host.lines,
  );
  const flow = demand[0];
  if (
    demand.length !== 1 ||
    !flow ||
    flow.itemRelationId !== host.item ||
    flow.quantityFieldId !== host.quantity ||
    flow.settledStockOperationId !== operationId ||
    !flow.states.length
  )
    return S.demand;
  return null;
}

function sourceOf(
  release: unknown,
  operationId: string,
  binding: LineStockBinding,
): ReservationSource {
  const { host } = binding;
  const flow = itemFlowsOf(release).find(
    (f) => f.direction === 'demand' && f.parentRelationId === host.lines,
  )!;
  const owner = rows(release, 'entities').find(
    (e) => e.entityId === host.entity,
  );
  return Object.freeze({
    operationId,
    recordType: host.entity,
    recordLabel: String(owner?.label ?? host.entity),
    lineEntity: host.lineEntity,
    lines: host.lines,
    item: host.item,
    quantity: host.quantity,
    ...(host.unit === undefined ? {} : { unit: host.unit }),
    location: Object.freeze({ ...host.location }),
    issueOperation: binding.slip.issueOperation,
    demand: Object.freeze({
      figureId: flow.figureId,
      stateField: flow.stateFieldId,
      states: Object.freeze([...flow.states]),
    }),
  });
}

function bindings(release: unknown) {
  // A binding that does not parse is not a source; it never throws here.
  return rows(release, 'operations').flatMap((operation) => {
    if (!Object.hasOwn(operation, 'lineStock') || !live(operation)) return [];
    const parsed = LineStockBinding.safeParse(operation.lineStock);
    return parsed.success
      ? [{ operationId: String(operation.operationId), binding: parsed.data }]
      : [];
  });
}

/** Every eligible source of a release, by record label then line table. */
export function reservationSources(
  release: unknown,
  access: ReservationSourceAccess = {},
): readonly ReservationSource[] {
  return Object.freeze(
    bindings(release)
      .filter(
        ({ operationId, binding }) =>
          sourceProblem(release, operationId, binding, access) === null,
      )
      .map(({ operationId, binding }) =>
        sourceOf(release, operationId, binding),
      )
      .sort((a, b) =>
        `${a.recordLabel} ${a.lines}`.localeCompare(
          `${b.recordLabel} ${b.lines}`,
        ),
      ),
  );
}

/**
 * The released source for a choice. Every named field must be the released
 * one; an omitted one keeps the released value. Refuses in plain words.
 */
export function resolveReservationSource(
  release: unknown,
  choice: ReservationSourceChoice,
  access: ReservationSourceAccess = {},
): ReservationSource {
  const S = RESERVATION_SOURCE_SENTENCES;
  const found = bindings(release).filter(
    ({ binding }) => binding.host.lines === choice.lines,
  );
  const only = found[0];
  if (found.length !== 1 || !only) throw new Error(S.missing);
  const problem = sourceProblem(
    release,
    only.operationId,
    only.binding,
    access,
  );
  if (problem) throw new Error(problem);
  const source = sourceOf(release, only.operationId, only.binding);
  const changed: string[] = [];
  if (choice.item !== undefined && choice.item !== source.item)
    changed.push('item');
  if (choice.quantity !== undefined && choice.quantity !== source.quantity)
    changed.push('quantity');
  if (choice.unit !== undefined && choice.unit !== source.unit)
    changed.push('unit');
  if (
    choice.location !== undefined &&
    (choice.location.on !== source.location.on ||
      choice.location.link !== source.location.relation)
  )
    changed.push('location');
  if (changed.length) throw new Error(`${S.changed} ${changed.join(', ')}.`);
  return source;
}
