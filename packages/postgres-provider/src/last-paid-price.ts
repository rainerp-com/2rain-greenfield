/**
 * PRICE-LIST-ANY-1: the last price paid to a supplier for an item: the newest
 * line of the same kind whose order was really placed. What a draft says, or
 * an order taken back, was never agreed (`stagesOf`, as the buying list has it).
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { itemFlowsOf } from '../../canonical-model/src/item-flow.js';
import type { CompiledStartingValue } from '../../canonical-model/src/starting-value-schema.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { stagesOf } from './flow-stages.js';
import { LineStockStorage } from './line-stock-guard.js';
import type { PriceAsk } from './starting-prices.js';

const itemOf = (storage: StorageTargetPayloadV1, rule: CompiledStartingValue) =>
  storage.relations.find((one) => one.relationId === rule.relationId)!
    .targetEntityId;

/** The field that says what one of the item is counted in. */
export const baseUnitOf = (
  storage: StorageTargetPayloadV1,
  rule: CompiledStartingValue,
) => `${itemOf(storage, rule).replace(':entity.', ':field.')}_base_unit`;

export async function lastPaidPrice(
  client: Pick<PoolClient, 'query'>,
  storage: StorageTargetPayloadV1,
  view: Pick<RequestRuntimeView, 'projections'>,
  rule: CompiledStartingValue,
  ask: PriceAsk,
  /** The line that asks: its own price is not one paid before. */
  recordId: string | null,
): Promise<{ readonly value: string; readonly basis: string } | null> {
  const prices = rule.prices!;
  const link = storage.relations.find(
    (one) => one.relationId === prices.party.via[0],
  );
  const flow = itemFlowsOf(view.projections.surface.payload).find(
    (one) =>
      one.direction === 'supply' && one.parentRelationId === link?.relationId,
  );
  if (!link || !flow || ask.partyId === null || ask.company === null)
    return null;
  const at = new LineStockStorage(storage);
  const line = at.entity(link.sourceEntityId);
  const order = at.entity(link.targetEntityId);
  // Items are shared by every company, so they stand outside `at`.
  const item = storage.entities.find(
    ({ entityId }) => entityId === itemOf(storage, rule),
  )!;
  const counted = item.columns.find(
    (one) => one.canonicalFieldId === baseUnitOf(storage, rule),
  );
  const values: unknown[] = [
    ask.company,
    ask.itemId,
    ask.partyId,
    [...stagesOf(view, flow).placed],
    recordId,
  ];
  const { currency } = prices;
  let named = '';
  if ('fieldId' in currency) {
    const owner = currency.via.length
      ? `o.${at.column(order, currency.fieldId)}`
      : `l.${at.column(line, currency.fieldId)}`;
    named = `AND ${owner} = $${String(values.push(ask.currency))}`;
  }
  // A price for a box says nothing of the price of one.
  let unit = '';
  if (prices.unitFieldId !== undefined && counted) {
    const own = `l.${at.column(line, prices.unitFieldId)}::text`;
    unit = `AND (nullif(trim(${own}), '') IS NULL OR lower(trim(${own})) = (
          SELECT lower(trim(i."${counted.physicalName}"::text))
            FROM north_star_module."${item.physicalTableName}" i
           WHERE i.tenant_id = l.tenant_id AND i.environment_id = l.environment_id
             AND i."${item.recordIdentity.column}" = l.${at.relation(line, rule.relationId!)}))`;
  }
  const { rows: paid } = await client.query<{
    line: string;
    order_id: string;
    price: string;
  }>(
    `SELECT l.${at.id(line)}::text AS line, o.${at.id(order)}::text AS order_id,
            l.${at.column(line, rule.fieldId)}::text AS price
       FROM ${at.table(line)} l
       JOIN ${at.table(order)} o
         ON o.tenant_id = l.tenant_id AND o.environment_id = l.environment_id
        AND o.${at.company(order)} = l.${at.company(line)}
        AND o.${at.id(order)} = l.${at.relation(line, link.relationId)}
      WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
        AND l.environment_id = north_star_internal.trusted_environment_id()
        AND l.${at.company(line)} = $1::uuid
        AND l.${at.relation(line, rule.relationId!)} = $2::uuid
        AND o.${at.relation(order, prices.party.relationId)} = $3::uuid
        AND o.${at.column(order, flow.stateFieldId)}::text = ANY($4::text[])
        AND l.${at.id(line)}::text IS DISTINCT FROM $5::text
        AND l.${at.archived(line)} IS NULL AND o.${at.archived(order)} IS NULL
        AND l.${at.column(line, rule.fieldId)} IS NOT NULL
        AND l.${at.column(line, prices.quantityFieldId)} > 0
        ${named} ${unit}`,
    values,
  );
  if (!paid.length) return null;
  // When an order was made is kept with its history, which the runtime's own
  // login reads; the role a record is written in is taken up again after it.
  const { rows: roles } = await client.query<{
    role: string;
    tenant: string;
    environment: string;
  }>(
    `SELECT current_user AS role,
            north_star_internal.trusted_tenant_id()::text AS tenant,
            north_star_internal.trusted_environment_id()::text AS environment`,
  );
  const writing = roles[0]!.role === 'north_star_module_runtime';
  if (writing) await client.query('RESET ROLE');
  const { rows: made } = await client.query<{ order_id: string; at: string }>(
    `SELECT record_id AS order_id, min(recorded_at)::text AS at
       FROM platform.trust_business_change_documents
      WHERE tenant_id = $3::uuid AND environment_id = $4::uuid
        AND record_type = $1 AND record_id = ANY($2::text[])
      GROUP BY record_id
      ORDER BY min(recorded_at) DESC, record_id DESC LIMIT 1`,
    [
      order.entityId,
      [...new Set(paid.map((one) => one.order_id))],
      roles[0]!.tenant,
      roles[0]!.environment,
    ],
  );
  if (writing) await client.query('SET LOCAL ROLE north_star_module_runtime');
  const [newest] = made;
  if (!newest) return null;
  const { rows: days } = await client.query<{ day: string }>(
    'SELECT day::text FROM north_star_internal.module_civil_days($1::uuid, $2::timestamptz, ARRAY[0])',
    [ask.company, newest.at],
  );
  const last = paid
    .filter((one) => one.order_id === newest.order_id)
    .sort((a, b) => b.line.localeCompare(a.line))[0]!;
  return {
    value: last.price,
    basis: `No price of this supplier in ${ask.currency}: the last price paid, on the order of ${days[0]!.day}`,
  };
}
