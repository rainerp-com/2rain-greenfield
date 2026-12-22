import { z } from 'zod';
import routes from './order-action-routes.json' with { type: 'json' };

// Older servers infer the action from the operation ID. A bound catalog must
// never be interpreted by such a server, even if all the IDs look familiar.
export const ORDER_ACTION_OPERATION_READER = 118;
export const ORDER_STOCK_LINE_OPERATION_READER = 119;
export const ORDER_RECEIPT_COST_OPERATION_READER = 121;
export const ORDER_RECEIPT_ORIGIN_OPERATION_READER = 122;
/** Sending goods back to a supplier: its own operation and grant, outside the
 * order action sets. It is never marked and never counted as a member. */
export const SUPPLIER_RETURN_OPERATION = 'goods_receipt_return';
const stockLineFields = z.strictObject({
  item_id: z.string(),
  unit_id: z.string(),
  quantity: z.string(),
});
export const OrderActionBinding = z.discriminatedUnion('bindingVersion', [
  z.strictObject({
    bindingVersion: z.literal('orderAction/v1'),
    action: z.enum([
      'post',
      'amend',
      'quantity',
      'close',
      'reopen',
      'cancel',
      'reserve',
      'release',
    ]),
  }),
  z.strictObject({
    bindingVersion: z.literal('orderAction/v2'),
    action: z.literal('post'),
    stockLineFields,
  }),
  z.strictObject({
    bindingVersion: z.literal('orderAction/v3'),
    action: z.literal('post'),
    stockLineFields: stockLineFields.extend({ unit_cost: z.string() }),
  }),
  z.strictObject({
    bindingVersion: z.literal('orderAction/v4'),
    action: z.literal('post'),
    stockLineFields: stockLineFields.extend({ unit_cost: z.string() }),
    orderLineRelation: z.string(),
  }),
]);
export type OrderActionBinding = z.infer<typeof OrderActionBinding>;

type Row = Record<string, unknown>;
const record = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (v: unknown, key: string): Row[] =>
  record(v) && Array.isArray(v[key]) ? v[key].filter(record) : [];
const reference = (v: unknown) => (record(v) ? v.targetId : undefined);
export function declaresOrderActions(value: unknown): boolean {
  return rows(value, 'operations').some((op) =>
    Object.hasOwn(op, 'orderAction'),
  );
}

export function declaresOrderStockLines(value: unknown) {
  return rows(value, 'operations').some(
    (op) =>
      record(op.orderAction) &&
      op.orderAction.bindingVersion === 'orderAction/v2',
  );
}

export function declaresOrderReceiptCost(value: unknown) {
  return rows(value, 'operations').some(
    (op) =>
      record(op.orderAction) &&
      op.orderAction.bindingVersion === 'orderAction/v3',
  );
}

export function declaresOrderReceiptOrigins(value: unknown) {
  return rows(value, 'operations').some(
    (op) =>
      record(op.orderAction) &&
      op.orderAction.bindingVersion === 'orderAction/v4',
  );
}

// Only the receiving post may select the reference back to its order line.
export function orderReceiptOrigins(value: unknown) {
  const origins: Record<string, string> = {};
  for (const op of rows(value, 'operations')) {
    if (
      !record(op.orderAction) ||
      op.orderAction.bindingVersion !== 'orderAction/v4'
    )
      continue;
    const bound = OrderActionBinding.safeParse(op.orderAction);
    const effect = op.effect;
    if (
      bound.success &&
      bound.data.bindingVersion === 'orderAction/v4' &&
      record(effect) &&
      reference(effect.capability) === routes.inbound.capability &&
      typeof op.operationId === 'string'
    ) {
      origins[
        op.operationId.split(':')[0] +
          ':entity.' +
          routes.inbound.members.post.line
      ] = bound.data.orderLineRelation;
    }
  }
  return Object.keys(origins).length ? origins : undefined;
}

// A v2 post chooses the scalar fields of its own stock line. The original
// document graph, transition grant and other actions are still mandatory.
export function orderStockLines(value: unknown) {
  const fields: Record<
    string,
    Extract<
      OrderActionBinding,
      { bindingVersion: 'orderAction/v2' | 'orderAction/v3' | 'orderAction/v4' }
    >['stockLineFields']
  > = {};
  for (const op of rows(value, 'operations')) {
    if (
      !record(op.orderAction) ||
      op.orderAction.bindingVersion === 'orderAction/v1'
    )
      continue;
    const bound = OrderActionBinding.safeParse(op.orderAction);
    const effect = op.effect;
    if (
      !bound.success ||
      bound.data.bindingVersion === 'orderAction/v1' ||
      !record(effect) ||
      typeof op.operationId !== 'string'
    )
      continue;
    const route = Object.values(routes).find(
      (r) => r.capability === reference(effect.capability),
    );
    if (route)
      fields[
        op.operationId.split(':')[0] + ':entity.' + route.members.post.line
      ] = bound.data.stockLineFields;
  }
  return Object.keys(fields).length ? fields : undefined;
}

// Use the released field for this exact line and role. Unmapped fields
// (including currency and cost status) keep their supplied identities.
// A missing value in a selected column must never fall back to another one.
export function orderStockFieldId(
  lines: ReturnType<typeof orderStockLines>,
  namespace: string,
  family: string,
  role: string,
): string {
  const fields = lines?.[namespace + ':entity.' + family];
  if (fields && Object.hasOwn(fields, role)) {
    return (fields as Readonly<Record<string, string>>)[role]!;
  }
  return namespace + ':field.' + family + '_' + role;
}

type Flow = keyof typeof routes;
type ActionIds<F extends Flow> = Readonly<
  Record<keyof (typeof routes)[F]['members'], string>
>;
type Catalog = { [F in Flow]?: ActionIds<F> };

// Compatibility contracts for the existing graphs: legacy operation local
// name, protected record local name and (only when different) grant local name.
// A release may give each operation a different ID. It cannot transfer the
// grant to a different action or make an old ID mean something else.
export function legacyOrderActions<F extends Flow>(
  flow: F,
  prefix: string,
): ActionIds<F> {
  return Object.fromEntries(
    Object.entries(routes[flow].members).map(([key, member]) => [
      key,
      prefix + member.legacyOperation,
    ]),
  ) as ActionIds<F>;
}

/** A stock role may follow a renamed post only on its own capability and
 * family. Both admission paths separately require the complete action set,
 * its original permission and human confirmation. */
export function matchesOrderPosting(
  binding: unknown,
  route: {
    readonly operation: string;
    readonly capability: string;
    readonly family: string;
  },
): boolean {
  const parsed = OrderActionBinding.safeParse(binding);
  return (
    parsed.success &&
    parsed.data.action === 'post' &&
    Object.values(routes).some(
      (contract) =>
        contract.capability === route.capability &&
        contract.members.post.legacyOperation === route.operation &&
        contract.members.post.entity === route.family,
    )
  );
}

/** Read the entire set, or refuse it. An absent set alone permits legacy
 * lookup. Never infer missing members in a partially bound catalog.
 * v1 keeps the single stock graph and the existing grants for each engine. */
export function orderActionCatalog(
  value: unknown,
  normalized = false,
): Catalog | null {
  if (!record(value) || !Array.isArray(value.operations)) return null;
  const operations = rows(value, 'operations');
  if (operations.length !== value.operations.length) return null;
  const result: Catalog = {};
  if (!declaresOrderActions(value)) return result;
  const counts = new Map<string, number>();
  const ids = new Set<string>();
  const namespaces = new Map<Flow, string>();
  for (const op of operations) {
    const effect = record(op.effect) ? op.effect : {};
    const capability = reference(effect.capability);
    const flow =
      capability === routes.inbound.capability
        ? 'inbound'
        : capability === routes.outbound.capability
          ? 'outbound'
          : undefined;
    const marked = Object.hasOwn(op, 'orderAction');
    if (!marked && (!flow || op.lifecycle === 'retired')) continue;
    if (
      !marked &&
      flow === 'inbound' &&
      typeof op.operationId === 'string' &&
      op.operationId.endsWith(':operation.' + SUPPLIER_RETURN_OPERATION)
    )
      continue;
    if (
      !flow ||
      op.lifecycle !== 'active' ||
      effect.kind !== 'registeredCapabilityEffect'
    )
      return null;
    counts.set(flow, (counts.get(flow) ?? 0) + 1);
    if (!marked) continue;
    const parsed = OrderActionBinding.safeParse(op.orderAction);
    if (
      !parsed.success ||
      (parsed.data.bindingVersion === 'orderAction/v3' && flow !== 'inbound') ||
      (parsed.data.bindingVersion === 'orderAction/v4' && flow !== 'inbound') ||
      typeof op.operationId !== 'string' ||
      op.tier !== 'o1' ||
      op.confirmation !== 'humanRequired'
    )
      return null;
    const action = parsed.data.action;
    const members: Record<
      string,
      {
        legacyOperation: string;
        entity: string;
        grant?: string;
        field?: string;
        bound?: string;
      }
    > = routes[flow].members;
    if (!Object.hasOwn(members, action)) return null;
    const ns = op.operationId.split(':')[0]!;
    if (
      (ns !== 'northstar.app' &&
        ns !== routes[flow].capability.split(':')[0]) ||
      !op.operationId.startsWith(ns + ':operation.') ||
      (namespaces.has(flow) && namespaces.get(flow) !== ns)
    )
      return null;
    namespaces.set(flow, ns);
    const {
      legacyOperation,
      entity,
      grant = legacyOperation,
      field,
      bound,
    } = members[action]!;
    // Both line commands share one grant. Their write bounds cannot be
    // interchanged: lowering to a recorded fact is distinct from applying
    // an explicitly approved value.
    const writes = rows(effect, 'gatedWrites');
    if (field) {
      const write = writes[0];
      if (
        writes.length !== 1 ||
        !write ||
        write.bound !== bound ||
        (normalized ? reference(write.field) : write.fieldId) !==
          ns + ':field.' + field ||
        (!normalized && write.entityId !== ns + ':entity.' + entity)
      )
        return null;
    } else if (Object.hasOwn(effect, 'gatedWrites')) return null;
    const permission = ns + ':permission.' + grant;
    if (
      (normalized ? reference(op.permission) : op.permissionId) !== permission
    )
      return null;
    if (normalized) {
      const query = rows(value, 'queries').find(
        (q) => q.queryId === reference(op.readBack),
      );
      const allowed = rows(value, 'permissions').find(
        (p) => p.permissionId === permission,
      );
      const target = ns + ':entity.' + entity;
      if (
        query?.lifecycle !== 'active' ||
        query.queryType !== 'get' ||
        reference(query.sourceEntity) !== target ||
        allowed?.lifecycle !== 'active' ||
        allowed.action !== 'transition' ||
        reference(allowed.resource) !== target
      )
        return null;
    }
    if (
      Object.entries(routes).some(([direction, contract]) =>
        Object.entries(contract.members).some(
          ([other, member]) =>
            (direction !== flow || other !== action) &&
            op.operationId === ns + ':operation.' + member.legacyOperation,
        ),
      )
    )
      return null;
    if (ids.has(op.operationId)) return null;
    ids.add(op.operationId);
    const selected: Record<string, string> = result[flow] ?? {};
    if (Object.hasOwn(selected, action)) return null;
    selected[action] = op.operationId;
    Object.assign(result, { [flow]: selected });
  }
  for (const flow of namespaces.keys()) {
    const required = Object.keys(routes[flow].members).length;
    if (
      counts.get(flow) !== required ||
      Object.keys(result[flow]!).length !== required
    )
      return null;
  }
  return result;
}
