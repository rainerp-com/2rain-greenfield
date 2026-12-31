/**
 * GOODS-ODD-1: `withBillPrice`'s company, on whose arrivals people say how many
 * came, how many of them are refused and who bears those. The choice is the
 * change Customize makes; nothing here names it to the program.
 */
import assert from 'node:assert/strict';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { billPriceApplication, billPriceDesign } from './bill-price-design.js';
import { withBillPrice, type BillPriceWorld } from './bill-price-world.js';
import { changed, type Json } from './part-for-record-designs.js';
import { instantOf, T } from './supplier-credit-world.js';

export const ARRIVALS = `northstar.app:entity.${T.receipt}`;
const BEARS = `northstar.app:option.${T.receipt}_lines_refused_goods_are_borne_by_the_`;
export const BEARER = {
  supplier: `${BEARS}supplier`,
  good: `${BEARS}good_ones`,
} as const;
export const refusedGoodsDesign = (
  from: Json = billPriceDesign(),
  entity: string = ARRIVALS,
): Json =>
  changed(from, {
    kind: 'declareStockCosts',
    entity,
    refused: true,
  });

export interface Came {
  readonly item: string;
  readonly arrived: string;
  readonly price: string;
  readonly refused?: string;
  readonly bearer?: keyof typeof BEARER;
  readonly lot?: string;
}

export const withRefusedGoods = (
  slug: string,
  run: (world: Awaited<ReturnType<typeof steps>>) => Promise<void>,
) =>
  withBillPrice(
    slug,
    async (w) => run(await steps(w)),
    billPriceApplication(refusedGoodsDesign()),
  );

async function steps(w: BillPriceWorld) {
  const supplier = w.supplierId;
  /** A line as a person types it; what is worked out is never sent. */
  const lineOf = (
    receipt: string,
    k: number,
    one: Came,
    origin: string,
  ): Promise<string> =>
    w.create(
      T.receipt + '_lines',
      {
        line_number: String(k + 1),
        description: 'Goods',
        unit: 'EA',
        arrived: one.arrived,
        price_of_one: one.price,
        ...(one.refused && { refused: one.refused }),
        ...(one.bearer && { refused_goods_are_borne_by: BEARER[one.bearer] }),
        ...(one.lot && { lot_or_serial: one.lot }),
      } as Record<string, ImmutableJsonValue>,
      {
        parent: receipt,
        product: one.item,
        stock_location: w.location,
        origin,
      },
    );
  /** What was ordered has come: a delivery, ready, not yet in stock. */
  const delivery = async (
    came: readonly Came[],
    at = new Date(Date.now() - 86_400_000),
    ready = true,
  ) => {
    const order = await w.create(
      T.order,
      { name: 'Order', currency: 'CAD' },
      { location: w.location, supplier },
    );
    const orderLines: string[] = [];
    for (const [k, one] of came.entries())
      orderLines.push(
        await w.create(
          T.order + '_lines',
          {
            line_number: String(k + 1),
            description: 'Goods',
            ordered: one.arrived,
            unit: 'EA',
            unit_price: one.price,
            amount: '0',
          },
          { parent: order, product: one.item },
        ),
      );
    await w.move(T.order, order, 'open');
    const receipt = await w.create(
      T.receipt,
      { name: 'Delivery', currency: 'CAD', received_at: instantOf(at) },
      { location: w.location, purchase_order: order },
    );
    const lines: string[] = [];
    for (const [k, one] of came.entries())
      lines.push(await lineOf(receipt, k, one, orderLines[k]!));
    if (ready) await w.move(T.receipt, receipt, 'mark_ready');
    return {
      order,
      orderLines,
      receipt,
      lines,
      supplierId: supplier,
      itemId: came[0]!.item,
    };
  };
  const received = async (came: readonly Came[], at?: Date) => {
    const bought = await delivery(came, at);
    const review = await w.confirm(bought.receipt, w.operation.receive);
    return { ...bought, review };
  };
  /** What a line keeps: good, paid for, and what one costs. */
  const kept = async (line: string) => {
    const table = physicalNameFor('table', `${ARRIVALS}_lines`);
    const column = (name: string) =>
      physicalNameFor(
        'column',
        `northstar.app:field.${T.receipt}_lines_${name}`,
      );
    const { rows } = await w.pool.query<Record<string, string | null>>(
      `SELECT trim_scale(${column('received')})::text AS good,trim_scale(${column('paid_for')})::text AS paid,trim_scale(${column('unit_cost')})::text AS cost
         FROM north_star_module.${table} WHERE record_id=$1`,
      [line],
    );
    assert.equal(rows.length, 1);
    return rows[0]!;
  };
  /** The movements of one paper: how many, at how many cents. */
  const movements = async (paper: string) =>
    (
      await w.pool.query<{ line: string; quantity: string; minor: string }>(
        `SELECT m.source_line_id::text AS line,trim_scale(m.quantity_delta)::text AS quantity,k.minor_delta::text AS minor
           FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
          WHERE m.source_record_id=$1 ORDER BY m.source_line_id`,
        [paper],
      )
    ).rows;
  return { ...w, delivery, received, lineOf, kept, movements };
}
