/**
 * GOODS-ODD-1: the design of `refused-goods-world.ts`, apart from the database
 * it runs on: people say how many of what came are refused and who bears those.
 */
import { billPriceDesign } from './bill-price-design.js';
import { changed, type Json } from './part-for-record-designs.js';
import { T } from './supplier-credit-design.js';

export const ARRIVALS = `northstar.app:entity.${T.receipt}`;
export const refusedGoodsDesign = (
  from: Json = billPriceDesign(),
  entity: string = ARRIVALS,
): Json =>
  changed(from, {
    kind: 'declareStockCosts',
    entity,
    refused: true,
  });
