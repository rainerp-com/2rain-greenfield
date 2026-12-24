/**
 * BUY-FROM-LIST-1: what the page "Order from this list" reads beside the
 * Buying worklist's own figures, and the one press that makes the orders.
 *
 * It reads with the signed-in person's own rights: who may not read the orders
 * and their lines is shown and offered nothing, for what stands on a draft
 * would be missing without a word. Prices come through that person's own read
 * of the order line, so a price kept from them stays kept.
 *
 * The press makes every order through its record type's own create, line by
 * line, each asked of the person's rights, in ONE transaction: all or none.
 * First it takes one key for each item, in one order, and reads the item's open
 * order lines again under it. When they are not the ones the person read, it
 * makes nothing and says so. That is what holds "never ordered twice": the
 * second of two people waits for the first and then sees the first one's draft.
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  buyingOrdersOf,
  exactDecimal,
  exactUnits,
  orderLineAmount,
  type BuyingOrders,
} from '../../canonical-model/src/buying-orders.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { LineStockStorage } from './line-stock-guard.js';
import {
  getOf,
  inBatches,
  queryOf,
  readable,
} from './line-stock-position-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  withRecordWrite,
  withRecordWriterChildRequest,
  writeTogether,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';

type Row = Record<string, unknown>;

/** A draft order that has the item already. */
export interface DraftedOrder {
  readonly orderId: string;
  readonly order: string;
  readonly quantity: string;
}
/** What was last paid, or asked, for one of the item in its own unit. */
export interface LastPrice {
  readonly price: string;
  readonly currency: string | null;
  /** When that order was made, and which one it is. */
  readonly madeAt: string | null;
  readonly orderId: string;
  readonly order: string;
}
export interface PastSupplier {
  readonly supplierId: string;
  /** Null when there is none this person may read in the item's unit. */
  readonly last: LastPrice | null;
  readonly currency: string | null;
  readonly placeId: string | null;
}
export interface BuyingFacts {
  /** On orders that do not count as on order yet. */
  readonly drafted: string;
  readonly drafts: readonly DraftedOrder[];
  /** Stands for every open line of the item: a press names what was read. */
  readonly mark: string;
  /** The newest first. */
  readonly suppliers: readonly PastSupplier[];
  readonly preferredSupplierId: string | null;
  readonly leadTimeDays: number | null;
}
export interface OrderToMake {
  readonly supplierId: string;
  readonly name: string;
  readonly currency: string | null;
  readonly placeId: string | null;
  readonly expected: string | null;
  readonly lines: readonly {
    readonly itemId: string;
    readonly item: string;
    readonly unit: string;
    readonly quantity: string;
    readonly price: string | null;
  }[];
}
export type BuyingPress =
  | {
      readonly status: 'made';
      readonly orders: readonly {
        readonly orderId: string;
        readonly supplierId: string;
        readonly name: string;
        readonly lines: number;
      }[];
    }
  /** Something was ordered, or taken off, since these items were read. */
  | { readonly status: 'changed'; readonly itemIds: readonly string[] }
  | { readonly status: 'withheld' };

class ItemsChanged extends Error {
  constructor(readonly itemIds: readonly string[]) {
    super('the open orders of an item changed');
  }
}
class OrderNotMade extends Error {
  readonly code = 'SEMANTIC_OPERATION_INPUT_INVALID' as const;
}

interface Shape extends BuyingOrders {
  readonly entityId: string;
  readonly lineEntityId: string;
  /** On the way to on order: from the first stage, not past it. */
  readonly before: ReadonlySet<string>;
  readonly open: ReadonlySet<string>;
}

function shapeOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
): Shape | null {
  const into = buyingOrdersOf(view.projections.surface.payload);
  const parent =
    into &&
    target.relations.find((r) => r.relationId === into.flow.parentRelationId);
  if (!into || !parent) return null;
  const { flow } = into;
  const { operations } = view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
  const moves = (operations ?? []).flatMap((o) => {
    const e = o.effect as Row | undefined;
    return o.lifecycle !== 'retired' &&
      e?.kind === 'transitionStateEffect' &&
      e.stateFieldId === flow.stateFieldId
      ? [{ from: String(e.fromStateId), to: String(e.toStateId) }]
      : [];
  });
  const open = new Set(flow.states);
  // A stage before on order is one from which it is reached and that no order
  // enters after it was on order, unless it is taken back to be changed.
  const reach = (from: Iterable<string>, step: 'from' | 'to') => {
    const other = step === 'from' ? 'to' : 'from';
    const found = new Set(from);
    for (let grew = true; grew;) {
      grew = false;
      for (const move of moves)
        if (
          found.has(move[step]) &&
          !found.has(move[other]) &&
          !open.has(move[other])
        ) {
          found.add(move[other]);
          grew = true;
        }
    }
    return found;
  };
  const entered = new Set(moves.map((m) => m.to));
  const first = [...new Set(moves.map((m) => m.from))].filter(
    (state) => !open.has(state) && !entered.has(state),
  );
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: readonly Row[];
  };
  // The stage its form edits: the first one also where a move leads back to it.
  const edited = (surfaces ?? []).flatMap((surface) => {
    const editor = surface.documentEditor as Row | undefined;
    return editor?.stateFieldId === flow.stateFieldId
      ? ((editor.editableStateIds as string[] | undefined) ?? [])
      : [];
  });
  const starts = [...first, ...edited].filter((state) => !open.has(state));
  const towards = reach(open, 'to');
  const before = [...reach(starts, 'from')].filter(
    (state) => !open.has(state) && towards.has(state),
  );
  return {
    ...into,
    entityId: parent.targetEntityId,
    lineEntityId: parent.sourceEntityId,
    open,
    before: new Set(before),
  };
}

interface OrderLine {
  readonly item: string;
  readonly line: string;
  readonly order_id: string;
  readonly name: string | null;
  readonly state: string;
  readonly supplier: string | null;
  readonly currency: string | null;
  readonly place: string | null;
  readonly unit: string | null;
  readonly quantity: string | null;
}

/** Every live line of these items on this kind of order, in one company. */
async function linesOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  shape: Shape,
  company: string,
  itemIds: readonly string[],
): Promise<OrderLine[]> {
  const storage = new LineStockStorage(target);
  const header = storage.entity(shape.entityId);
  const line = storage.entity(shape.lineEntityId);
  const place = target.relations.find((r) => r.relationId === shape.place);
  const { rows } = await client.query<OrderLine>(
    `SELECT l.${storage.relation(line, shape.flow.itemRelationId)}::text AS item,
            l.${storage.id(line)}::text AS line,
            o.${storage.id(header)}::text AS order_id,
            o.${storage.column(header, shape.name)}::text AS name,
            o.${storage.column(header, shape.flow.stateFieldId)}::text AS state,
            o.${storage.relation(header, shape.supplier)}::text AS supplier,
            ${shape.currency ? `o.${storage.column(header, shape.currency)}::text` : 'NULL::text'} AS currency,
            ${
              place
                ? place.sourceEntityId === shape.entityId
                  ? `o.${storage.relation(header, place.relationId)}::text`
                  : `l.${storage.relation(line, place.relationId)}::text`
                : 'NULL::text'
            } AS place,
            ${shape.unit ? `l.${storage.column(line, shape.unit)}::text` : 'NULL::text'} AS unit,
            trim_scale(l.${storage.column(line, shape.flow.quantityFieldId)})::text AS quantity
       FROM ${storage.table(line)} l
       JOIN ${storage.table(header)} o
         ON o.tenant_id = l.tenant_id AND o.environment_id = l.environment_id
        AND o.${storage.company(header)} = l.${storage.company(line)}
        AND o.${storage.id(header)} = l.${storage.relation(line, shape.flow.parentRelationId)}
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.${storage.company(line)} = $1::uuid
        AND l.${storage.relation(line, shape.flow.itemRelationId)} = ANY($2::uuid[])
        AND l.${storage.archived(line)} IS NULL
        AND o.${storage.archived(header)} IS NULL
      ORDER BY line`,
    [company, itemIds],
  );
  return rows;
}

/** One word for the open lines of an item, whoever ordered them. */
function markOf(shape: Shape, lines: readonly OrderLine[]): string {
  return createHash('sha256')
    .update(
      JSON.stringify(
        lines
          .filter((l) => shape.before.has(l.state) || shape.open.has(l.state))
          .map((l) => [l.line, l.quantity, l.state]),
      ),
    )
    .digest('hex')
    .slice(0, 32);
}
const byItem = (lines: readonly OrderLine[], itemId: string) =>
  lines.filter((l) => l.item === itemId);

export function buyingOrders(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
  operations: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >,
  mediation: Pick<SemanticOperationMediationAuthority, 'issueInvocation'>,
) {
  const mayRead = async (
    view: RequestRuntimeView,
    company: string,
    shape: Shape,
  ) => {
    for (const queryId of [
      getOf(shape.entityId),
      queryOf(shape.entityId),
      getOf(shape.lineEntityId),
      queryOf(shape.lineEntityId),
    ])
      if (
        (await queries.previewEligibility(view, queryId, company)) !==
        'eligible'
      )
        return false;
    return true;
  };
  const createOf = (view: RequestRuntimeView, entityId: string) => {
    const found = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (op) =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'createRecordEffect' &&
        op.effect.entity.targetId === entityId &&
        op.operationId ===
          `${entityId.replace(':entity.', ':operation.')}_create`,
    );
    if (!found)
      throw new OrderNotMade('This kind of order cannot be made any more.');
    return found;
  };

  /** What an order line itself says it cost, as this person may read it. */
  const priceOn = async (
    view: RequestRuntimeView,
    company: string,
    shape: Shape,
    line: OrderLine,
  ): Promise<string | null> => {
    if (shape.price === undefined) return null;
    const queryId = getOf(shape.lineEntityId);
    const scope = registeredSemanticQueryFromPinnedView(view, queryId);
    const { records } = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId: line.line,
        ...(scope?.legalEntityScope && {
          [scope.legalEntityScope.operand.parameterId]: company,
        }),
      },
    });
    const price = records[0] && readable(records[0], shape.price);
    return price ? exactDecimal(exactUnits(price)) : null;
  };

  return {
    /** Which record type the list orders into; null when it does not. */
    async into(view: RequestRuntimeView) {
      if (!buyingOrdersOf(view.projections.surface.payload)) return null;
      const shape = shapeOf(view, await storageOf(pool, view));
      return (
        shape && {
          entityId: shape.entityId,
          priced: shape.price !== undefined,
          currency: shape.currency !== undefined,
          place: shape.place !== undefined,
          expected: shape.expected !== undefined,
          createOperationIds: [
            createOf(view, shape.entityId).operationId,
            createOf(view, shape.lineEntityId).operationId,
          ],
        }
      );
    },

    async read(
      view: RequestRuntimeView,
      company: string,
      items: readonly { readonly itemId: string; readonly unit: string }[],
    ): Promise<ReadonlyMap<string, BuyingFacts> | 'withheld'> {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      if (!shape || !(await mayRead(view, company, shape))) return 'withheld';
      const itemIds = items.map((i) => i.itemId);
      if (!itemIds.length) return new Map();
      const lines = await moduleRead(pool, view, (client) =>
        linesOf(client, target, shape, company, itemIds),
      );
      // Really ordered once: a draft's price was never agreed.
      const past = lines.filter(
        (l) => l.supplier !== null && !shape.before.has(l.state),
      );
      const madeAt = new Map(
        past.length
          ? (
              await withTrustedRequestRead(
                pool,
                trustedContextForRequestRuntimeView(view),
                (client) =>
                  client.query<{ id: string; at: Date }>(
                    `SELECT record_id AS id, min(recorded_at) AS at
                       FROM platform.trust_business_change_documents
                      WHERE tenant_id = $1 AND environment_id = $2
                        AND record_type = $3 AND record_id = ANY($4::text[])
                      GROUP BY record_id`,
                    [
                      view.tenantId,
                      view.environmentId,
                      shape.entityId,
                      [...new Set(past.map((l) => l.order_id))],
                    ],
                  ),
              )
            ).rows.map((row) => [row.id, row.at] as const)
          : [],
      );
      const at = (line: OrderLine) => madeAt.get(line.order_id)?.getTime() ?? 0;
      const newest = (a: OrderLine, b: OrderLine) =>
        at(b) - at(a) || b.line.localeCompare(a.line);
      const plans = await planned(view, itemIds);
      const facts = await inBatches(items, async ({ itemId, unit }) => {
        const own = byItem(lines, itemId);
        const drafts = own.filter((l) => shape.before.has(l.state));
        const suppliers = [
          ...Map.groupBy(
            byItem(past, itemId).sort(newest),
            (l) => l.supplier!,
          ).entries(),
        ].slice(0, 5);
        const known: PastSupplier[] = [];
        for (const [supplierId, bought] of suppliers) {
          const [latest] = bought;
          // A price for a box says nothing of the price of one.
          const same = bought.find((l) => l.unit === null || l.unit === unit);
          const price = same && (await priceOn(view, company, shape, same));
          known.push({
            supplierId,
            currency: latest!.currency,
            placeId: latest!.place,
            last:
              same && price
                ? {
                    price,
                    currency: same.currency,
                    madeAt: madeAt.get(same.order_id)?.toISOString() ?? null,
                    orderId: same.order_id,
                    order: same.name ?? 'Order',
                  }
                : null,
          });
        }
        return [
          itemId,
          {
            drafted: exactDecimal(
              drafts.reduce(
                (sum, l) => sum + exactUnits(l.quantity ?? '0'),
                0n,
              ),
            ),
            drafts: drafts.map((l) => ({
              orderId: l.order_id,
              order: l.name ?? 'Order',
              quantity: l.quantity ?? '0',
            })),
            mark: markOf(shape, own),
            suppliers: known,
            ...(plans.get(itemId) ?? {
              preferredSupplierId: null,
              leadTimeDays: null,
            }),
          },
        ] as const;
      });
      return new Map(facts);
    },

    /** One press; `key` is the form's own, so the same form sent twice makes
     * the orders once and answers the same. */
    async make(
      view: RequestRuntimeView,
      company: string,
      key: string,
      items: ReadonlyMap<string, string>,
      orders: readonly OrderToMake[],
    ): Promise<BuyingPress> {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      if (!shape || !(await mayRead(view, company, shape)))
        return { status: 'withheld' };
      const header = createOf(view, shape.entityId);
      const line = createOf(view, shape.lineEntityId);
      const context = trustedContextForRequestRuntimeView(view);
      const create = (
        operationId: string,
        part: string,
        input: ImmutableJsonValue,
      ) =>
        withRecordWriterChildRequest(view, async (child) => {
          const done = await operations.invoke(
            child,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId,
              input,
              idempotencyKey: openedRecordKey(key, part),
              confirmationGrant: null,
            },
            mediation.issueInvocation(child, 'UI', company),
          );
          if (done.outcome !== 'succeeded')
            throw new OrderNotMade('An order could not be made.');
        });
      const lineHolds = (id: string | undefined) =>
        id !== undefined &&
        (target.relations.find((r) => r.relationId === id)?.sourceEntityId ??
          (target.entities
            .find((e) => e.entityId === shape.lineEntityId)
            ?.columns.some((c) => c.canonicalFieldId === id)
            ? shape.lineEntityId
            : shape.entityId)) === shape.lineEntityId;
      const values = (
        entries: readonly (readonly [string | undefined, string | null])[],
      ) =>
        Object.fromEntries(
          entries.flatMap(([id, value]) =>
            id === undefined || value === null ? [] : [[id, value]],
          ),
        );
      const recordOf = (index: number) =>
        openedRecordKey(key, `order-${String(index)}-record`);
      try {
        await writeTogether(pool, context, async () => {
          await withRecordWrite(pool, context, async (client) => {
            // This very form was sent before: its writes answer for themselves.
            const again = await client.query(
              `SELECT 1 FROM platform.semantic_operation_receipts
                WHERE (tenant_id, environment_id, action_id, idempotency_key) = ($1, $2, $3, $4)`,
              [
                view.tenantId,
                view.environmentId,
                header.operationId,
                openedRecordKey(key, 'order-0'),
              ],
            );
            if (again.rowCount) return;
            const itemIds = [...items.keys()].sort();
            for (const itemId of itemIds)
              await client.query(
                "SELECT pg_advisory_xact_lock(hashtextextended('northstar.buying-order:' || $1, 0))",
                [
                  JSON.stringify([
                    view.tenantId,
                    view.environmentId,
                    company,
                    itemId,
                  ]),
                ],
              );
            const now = await withModuleRuntimeRole(client, () =>
              linesOf(client, target, shape, company, itemIds),
            );
            const changed = itemIds.filter(
              (id) => markOf(shape, byItem(now, id)) !== items.get(id),
            );
            if (changed.length) throw new ItemsChanged(changed);
          });
          for (const [index, order] of orders.entries()) {
            const recordId = recordOf(index);
            const placed = lineHolds(shape.place);
            const dated = lineHolds(shape.expected);
            await create(header.operationId, `order-${String(index)}`, {
              recordId,
              legalEntityId: company,
              values: values([
                [shape.name, order.name],
                [shape.currency, order.currency],
                [dated ? undefined : shape.expected, order.expected],
              ]),
              relations: values([
                [shape.supplier, order.supplierId],
                [placed ? undefined : shape.place, order.placeId],
              ]),
            });
            for (const [at, one] of order.lines.entries())
              await create(
                line.operationId,
                `order-${String(index)}-line-${String(at)}`,
                {
                  recordId: openedRecordKey(
                    key,
                    `order-${String(index)}-line-${String(at)}-record`,
                  ),
                  legalEntityId: company,
                  values: values([
                    [shape.lineNumber, String(at + 1)],
                    [shape.description, one.item],
                    [shape.unit, one.unit],
                    [shape.flow.quantityFieldId, one.quantity],
                    [shape.price, one.price],
                    [
                      shape.amount,
                      one.price === null
                        ? null
                        : orderLineAmount(one.quantity, one.price),
                    ],
                    [dated ? shape.expected : undefined, order.expected],
                  ]),
                  relations: values([
                    [shape.flow.parentRelationId, recordId],
                    [shape.flow.itemRelationId, one.itemId],
                    [placed ? shape.place : undefined, order.placeId],
                  ]),
                },
              );
          }
        });
      } catch (error) {
        if (error instanceof ItemsChanged)
          return { status: 'changed', itemIds: error.itemIds };
        throw error;
      }
      return {
        status: 'made',
        orders: orders.map((order, index) => ({
          orderId: recordOf(index),
          supplierId: order.supplierId,
          name: order.name,
          lines: order.lines.length,
        })),
      };
    },
  };

  /** The item's preferred supplier and lead time, where the person may read
   * the planning list; else neither is known. */
  async function planned(view: RequestRuntimeView, itemIds: readonly string[]) {
    const found = new Map<
      string,
      Pick<BuyingFacts, 'preferredSupplierId' | 'leadTimeDays'>
    >();
    const shape = buyingOrdersOf(view.projections.surface.payload)!;
    const ns = shape.name.split(':')[0]!;
    if (
      (await queries.previewEligibility(view, `${ns}:query.item_get`, null)) !==
      'eligible'
    )
      return found;
    const target = await storageOf(pool, view);
    const item = target.entities.find(
      (e) => e.entityId === `${ns}:entity.item`,
    );
    const column = (local: string) =>
      item?.columns.find(
        (c) => c.canonicalFieldId === `${ns}:field.item_${local}`,
      )?.physicalName;
    const supplier = column('preferred_supplier_id');
    const lead = column('lead_time_days');
    if (!item || !supplier || !lead) return found;
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{
        id: string;
        supplier: string | null;
        lead: string | null;
      }>(
        `SELECT record_id::text AS id, "${supplier}"::text AS supplier, "${lead}"::text AS lead
           FROM north_star_module."${item.physicalTableName}"
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND record_id = ANY($1::uuid[])`,
        [itemIds],
      ),
    );
    for (const row of rows)
      found.set(row.id, {
        preferredSupplierId: row.supplier || null,
        leadTimeDays: row.lead === null ? null : Number(row.lead),
      });
    return found;
  }
}
export type BuyingOrdersGateway = ReturnType<typeof buyingOrders>;
