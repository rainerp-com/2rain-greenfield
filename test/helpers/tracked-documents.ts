import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { NS, type prepareLineStockWorld } from './line-stock-world.js';

type World = Awaited<ReturnType<typeof prepareLineStockWorld>>;

/** Followed items made from the world's own demo item. */
export function itemsOf(w: Pick<World, 'world' | 'item' | 'succeeded'>) {
  return async (mode: 'none' | 'batch' | 'unit', name: string) => {
    const seeded = (await w.world.read('item', w.item)).values;
    const recordId = randomUUID();
    const values = Object.fromEntries(
      Object.entries(seeded).filter(
        ([key, value]) =>
          value !== null &&
          !key.startsWith(`${NS}derived_`) &&
          !key.endsWith('_search_text'),
      ),
    ) as Record<string, ImmutableJsonValue>;
    w.succeeded(
      await w.world.invoke('item_create', {
        recordId,
        values: {
          ...values,
          [`${NS}field.item_sku`]: name,
          [`${NS}field.item_name`]: name,
          [`${NS}field.item_tracking`]: `${NS}option.item_tracking_${mode}`,
        },
        relations: {},
      }),
    );
    return recordId;
  };
}

/** Stock that comes in on the supplied adjustment, one line to a number. */
export async function comesIn(
  world: Pick<World['world'], 'create' | 'invoke'>,
  itemId: string,
  location: string,
  lines: readonly (readonly [number: string, quantity: string])[],
  /** When it came in, for stock that has to have been there before. */
  at: string = new Date().toISOString(),
) {
  const recordId = randomUUID();
  await world.create(
    'inventory_transaction',
    {
      actor_id: 'fixture',
      effective_at: at,
      recorded_at: new Date().toISOString(),
      reason_code: 'SETUP',
      reason_narrative: 'Opening numbers',
      source_id: recordId,
      source_type: 'inventoryTransaction',
      state: `${NS}option.inventory_transaction_state_draft`,
      type: `${NS}option.inventory_transaction_type_adjustment`,
    },
    {},
    recordId,
  );
  for (const [index, [number, quantity]] of lines.entries())
    await world.create(
      'inventory_transaction_line',
      {
        item_id: itemId,
        to_location_id: location,
        line_number: String(index + 1),
        quantity,
        unit_id: 'EA',
        // Goods that are not followed come in without one.
        ...(number && { tracking_number: number }),
      },
      { transaction: recordId },
    );
  const posted = await world.invoke('inventory_transaction_post', {
    recordId,
    expectedRevision: 1,
  });
  if (posted.outcome !== 'succeeded')
    throw new Error(`numbers did not come in: ${JSON.stringify(posted)}`);
}

export const refused = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    return `${String((error as { code?: string }).code)}: ${String(error)}`;
  }
  return 'not refused';
};

/** What PostgreSQL holds of an item by number and place. */
export async function ledger(
  pool: {
    query: (text: string, values: unknown[]) => Promise<{ rows: unknown[] }>;
  },
  itemId: string,
  home: string,
) {
  const { rows } = await pool.query(
    `SELECT north_star_internal.inventory_stock_plan(tenant_id,environment_id,release_id) AS plan
       FROM platform.active_release_pointers LIMIT 1`,
    [],
  );
  const movement = (
    rows[0] as {
      plan: {
        entities: {
          factStorage?: { fieldColumns: Record<string, string> };
          physicalTableName: string;
          columns: { canonicalFieldId: string; physicalName: string }[];
        }[];
      };
    }
  ).plan.entities.find((e) => e.factStorage)!;
  const c = movement.factStorage!.fieldColumns;
  const number = movement.columns.find((x) =>
    x.canonicalFieldId?.endsWith('inventory_movement_tracking_number'),
  )!.physicalName;
  const held = await pool.query(
    `SELECT coalesce("${number}",'-') || CASE "${c.locationId}"::text WHEN $2 THEN '' ELSE '@out' END AS key,
            trim_scale(sum("${c.quantityDelta}"))::text AS n
       FROM north_star_module."${movement.physicalTableName}"
      WHERE "${c.itemId}"::text=$1 GROUP BY 1 HAVING sum("${c.quantityDelta}")<>0 ORDER BY 1`,
    [itemId, home],
  );
  return Object.fromEntries(
    (held.rows as { key: string; n: string }[]).map((r) => [r.key, r.n]),
  );
}
