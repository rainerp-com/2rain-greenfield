import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool, PoolClient } from 'pg';

import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredSemanticQueryFromPinnedView,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { storageOf } from './charge-so-far.js';
import {
  fulfillmentBinding,
  fulfillmentColumn,
  fulfillmentDecimal,
  fulfillmentQuantity,
  fulfillmentTable,
  heldNumberOf,
  quoteFulfillmentIdentifier as q,
} from './fulfillment.js';
import { reservationRemaining } from './fulfillment-lifecycle.js';
import { itemTrackingStorage } from './inventory-write-invariants.js';
import {
  frozenLineStockBindings,
  LineStockStorage,
} from './line-stock-guard.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

/**
 * LOT-SERIAL-2: what the forms ask about lot and serial numbers -- how an item
 * is followed, and which numbers are free at one place. The second is asked
 * only for a person who may read that company's stock movements, checked
 * through the declared movement list under current policy.
 */
export interface StockNumberOnHand {
  readonly number: string;
  readonly free: string;
}

/** One module-role read, inside a page's snapshot or in its own transaction. */
export function moduleRead<T>(
  pool: Pool,
  view: RequestRuntimeView,
  read: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client, snapshot) =>
      snapshot
        ? read(client)
        : withModuleRuntimeRole(client, () => read(client)),
    MODULE_RUNTIME_READ_ROLE,
  );
}

/** Whether the reader may read the company's stock movements. */
export async function mayReadMovements(
  queries: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  company: string,
): Promise<boolean> {
  const movement = storage.entities.find((entity) =>
    entity.entityId.endsWith(':entity.inventory_movement'),
  );
  if (!movement) return false;
  const query = registeredSemanticQueryFromPinnedView(
    view,
    movement.entityId.replace(':entity.', ':query.') + '_list',
  );
  if (!query?.legalEntityScope) return false;
  try {
    await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        includeArchived: false,
        [query.legalEntityScope.operand.parameterId]: company,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          matchMode: 'substring',
          pageSize: 1,
          relationLabels: [],
          search: '',
          sort: [],
        },
      },
    });
    return true;
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return false;
    throw error;
  }
}

export function stockNumbersRead(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'invoke'>,
) {
  const read = {
    /**
     * The lines of one record that take stock: how each line's item is
     * followed and which numbers are free where the line takes from. The
     * caller names lines its reader was already shown.
     */
    async onLines(
      view: RequestRuntimeView,
      where: {
        readonly company: string;
        readonly takeOperationId: string;
        readonly lineIds: readonly string[];
      },
    ) {
      const found = new Map<
        string,
        {
          readonly mode: 'none' | 'batch' | 'unit';
          readonly onHand: readonly StockNumberOnHand[] | 'withheld';
        }
      >();
      const take = frozenLineStockBindings(
        view.projections.operation.payload,
      ).find(({ operationId }) => operationId === where.takeOperationId);
      if (!take || !where.lineIds.length) return found;
      const target = await storageOf(pool, view);
      const storage = new LineStockStorage(target);
      const { host } = take.binding;
      const line = storage.entity(host.lineEntity);
      const header = storage.entity(host.entity);
      const place =
        host.location.on === 'line'
          ? `l.${storage.relation(line, host.location.relation)}`
          : `h.${storage.relation(header, host.location.relation)}`;
      const { rows } = await moduleRead(pool, view, (client) =>
        client.query<{
          id: string;
          item: string | null;
          location: string | null;
        }>(
          `SELECT l.${storage.id(line)}::text AS id, l.${storage.relation(line, host.item)}::text AS item,
                  ${place}::text AS location
             FROM ${storage.table(line)} l JOIN ${storage.table(header)} h
               ON h.tenant_id = l.tenant_id AND h.environment_id = l.environment_id
              AND h.${storage.company(header)} = l.${storage.company(line)}
              AND h.${storage.id(header)} = l.${storage.relation(line, host.lines)}
            WHERE l.${storage.company(line)} = $1::uuid
              AND l.${storage.id(line)} = ANY($2::uuid[])`,
          [where.company, where.lineIds],
        ),
      );
      const modes = await read.modes(view, [
        ...new Set(rows.flatMap((row) => (row.item ? [row.item] : []))),
      ]);
      for (const row of rows) {
        const mode = (row.item && modes.get(row.item)) || 'none';
        found.set(row.id, {
          mode,
          onHand:
            mode === 'none' || !row.location
              ? []
              : await read.onHand(view, {
                  company: where.company,
                  itemId: row.item!,
                  locationId: row.location,
                }),
        });
      }
      return found;
    },
    async modes(view: RequestRuntimeView, itemIds: readonly string[]) {
      const modes = new Map<string, 'none' | 'batch' | 'unit'>();
      const [tracking] = itemTrackingStorage(await storageOf(pool, view));
      if (!tracking || !itemIds.length) return modes;
      const { item, fieldId, modeOf } = tracking;
      const column = item.columns.find(
        (candidate) => candidate.canonicalFieldId === fieldId,
      )!.physicalName;
      const { rows } = await moduleRead(pool, view, (client) =>
        client.query<{ id: string; mode: string | null }>(
          `SELECT ${q(item.recordIdentity.column)}::text AS id, ${q(column)} AS mode
             FROM ${fulfillmentTable(item)}
            WHERE tenant_id = north_star_internal.trusted_tenant_id()
              AND environment_id = north_star_internal.trusted_environment_id()
              AND ${q(item.recordIdentity.column)} = ANY($1::uuid[])`,
          [itemIds],
        ),
      );
      for (const row of rows) modes.set(row.id, modeOf(row.mode));
      return modes;
    },
    async onHand(
      view: RequestRuntimeView,
      where: {
        readonly company: string;
        readonly itemId: string;
        readonly locationId: string;
      },
    ): Promise<readonly StockNumberOnHand[] | 'withheld'> {
      const storage = await storageOf(pool, view);
      if (!(await mayReadMovements(queries, view, storage, where.company)))
        return 'withheld';
      const binding = fulfillmentBinding(storage);
      const movement = storage.entities.find((entity) =>
        entity.entityId.endsWith(':entity.inventory_movement'),
      )!;
      const m = (name: string) =>
        q(fulfillmentColumn(movement, `inventory_movement_${name}`));
      const context = trustedContextForRequestRuntimeView(view);
      return moduleRead(pool, view, async (client) => {
        const { rows } = await client.query<{ number: string; held: string }>(
          `SELECT ${m('tracking_number')} AS number, sum(${m('quantity_delta')})::text AS held
             FROM ${fulfillmentTable(movement)}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${q(movement.legalEntity!.column)} = $3
              AND ${m('item_id')} = $4 AND ${m('location_id')} = $5
              AND ${m('tracking_number')} IS NOT NULL AND archived_at IS NULL
            GROUP BY 1 HAVING sum(${m('quantity_delta')}) > 0 ORDER BY 1 LIMIT 500`,
          [
            context.tenantId,
            context.environmentId,
            where.company,
            where.itemId,
            where.locationId,
          ],
        );
        const free = new Map(
          rows.map((row) => [row.number, fulfillmentQuantity(plain(row.held))]),
        );
        if (binding) {
          const r = (name: string) =>
            q(fulfillmentColumn(binding.reservation, `reservation_${name}`));
          const holds = await client.query<Record<string, unknown>>(
            `SELECT * FROM ${fulfillmentTable(binding.reservation)}
              WHERE tenant_id = $1 AND environment_id = $2
                AND ${q(binding.reservation.legalEntity!.column)} = $3
                AND ${r('item_id')} = $4 AND ${r('location_id')} = $5
                AND ${r('state')} LIKE ANY(ARRAY['%_active','%_partially_consumed'])
                AND archived_at IS NULL`,
            [
              context.tenantId,
              context.environmentId,
              where.company,
              where.itemId,
              where.locationId,
            ],
          );
          for (const hold of holds.rows) {
            const number = heldNumberOf(binding, hold);
            if (number === null || !free.has(number)) continue;
            free.set(
              number,
              free.get(number)! -
                (await reservationRemaining(
                  client,
                  binding,
                  { context },
                  where.company,
                  hold,
                )),
            );
          }
        }
        return [...free]
          .filter(([, quantity]) => quantity > 0n)
          .map(([number, quantity]) => ({
            number,
            free: fulfillmentDecimal(quantity),
          }));
      });
    },
  };
  return read;
}

/** A numeric's text without its column scale. */
function plain(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/u, '') : value;
}
