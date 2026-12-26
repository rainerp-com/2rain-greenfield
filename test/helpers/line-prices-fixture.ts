/**
 * PRICE-LIST-ANY-1: two trades whose lines start from a price. A wholesaler's
 * orders name their currency and their day; a repair shop's parts are always in
 * CAD and priced on the day they are added. Test words only: no runtime code
 * knows them. All numbers are invented.
 */
import { randomUUID } from 'node:crypto';

import type { ProofWorld } from './proof-world.js';
import {
  changeSet,
  entity,
  field,
  relation,
} from './starting-values-fixture.js';
import { typed } from './starting-values-world.js';

type Json = Record<string, unknown>;
const N = 'northstar.app:';
export { changeSet, entity, field, relation };
export const ORDERS = 'custom_orders';
export const LINES = `${ORDERS}_lines`;
export const REPAIRS = 'custom_repairs';
export const PARTS = `${REPAIRS}_lines`;
export const BUYS = 'custom_buys';
export const BUY_LINES = `${BUYS}_lines`;
export const SUPPLIER_PRICES = 'custom_supplier_prices';

const named = { label: 'Name', type: 'text', required: true };
export const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const inOwn = (label: string, of: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldId: field(`${of}_currency`) },
});
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [named, ...fields],
});
const link = (of: string, to: string, label: string) => ({
  kind: 'addLink',
  entity: entity(of),
  target: entity(to),
  label,
  required: false,
});
const count = (label: string) => ({ label, type: 'decimal', scale: 2 });
const table = (of: string, label: string, fields: readonly unknown[]) => ({
  kind: 'addLineTable',
  entity: entity(of),
  label,
  fields: [{ label: 'What', type: 'text' }, ...fields],
});
const fixedAtCreation = (of: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(of),
  value: { kind: 'createOnly', fieldId: field(`${of}_currency`) },
});
/** Quantity times price, on a field that a person typed until then. */
export const worksOut = (
  of: string,
  quantity = 'quantity',
  more: Json = {},
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(of),
  value: {
    kind: 'derived',
    fieldId: field(`${of}_amount`),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: field(`${of}_${quantity}`) },
      right: { kind: 'field', fieldId: field(`${of}_price`) },
    },
    ...more,
  },
});
const CURRENCY = { label: 'Currency', type: 'currency', required: true };

const step = (name: string, patch: unknown) => ({ name, draft: () => patch });
/** The types as they are there, live, before any price is looked up. The
 * amount of an order's line must be typed. */
export const PRICE_SETUP = [
  step(
    'Orders, repairs and buying',
    changeSet([
      type('Orders', [CURRENCY, { label: 'Order date', type: 'date' }]),
      type('Buys', [CURRENCY, { label: 'Order date', type: 'date' }]),
      type('Repairs', []),
      fixedAtCreation(BUYS),
      link(ORDERS, 'party', 'Customer'),
      link(BUYS, 'party', 'Supplier'),
      link(REPAIRS, 'party', 'Customer'),
    ]),
  ),
  step(
    'Their lines',
    changeSet([
      table(ORDERS, 'Lines', [
        count('Quantity'),
        { label: 'Unit', type: 'text' },
        { ...inOwn('Price', ORDERS), required: true },
        { ...inOwn('Amount', ORDERS), required: true },
      ]),
      table(BUYS, 'Lines', [
        count('Quantity'),
        inOwn('Price', BUYS),
        inOwn('Amount', BUYS),
      ]),
      table(REPAIRS, 'Lines', [count('Quantity'), cad('Price'), cad('Amount')]),
      link(LINES, 'item', 'Item'),
      link(BUY_LINES, 'item', 'Item'),
      link(PARTS, 'item', 'Part'),
    ]),
  ),
  step('What bought lines come to', worksOut(BUY_LINES)),
];

export const orderPrice = {
  kind: 'declareStartingValue',
  entity: entity(LINES),
  fieldId: field(`${LINES}_price`),
  from: `priceLists ${relation(`${LINES}_item`)}`,
  quantityField: field(`${LINES}_quantity`),
  whose: relation(`${ORDERS}_customer`),
  day: field(`${ORDERS}_order_date`),
};
export const partPrice = {
  kind: 'declareStartingValue',
  entity: entity(PARTS),
  fieldId: field(`${PARTS}_price`),
  from: `priceLists ${relation(`${PARTS}_part`)}`,
  quantityField: field(`${PARTS}_quantity`),
  whose: relation(`${REPAIRS}_customer`),
  day: 'today',
};
export const buyPrice = {
  kind: 'declareStartingValue',
  entity: entity(BUY_LINES),
  fieldId: field(`${BUY_LINES}_price`),
  from: `supplierPrices ${relation(`${BUY_LINES}_item`)}`,
  quantityField: field(`${BUY_LINES}_quantity`),
  whose: relation(`${BUYS}_supplier`),
  day: field(`${BUYS}_order_date`),
};
export const PRICE_RULES = [
  step('A line starts from the price lists', orderPrice),
  step(
    'What an order line comes to',
    worksOut(LINES, 'quantity', { savedRecords: 'keep' }),
  ),
  step(
    'A part and a bought line too',
    changeSet([
      partPrice,
      buyPrice,
      worksOut(PARTS, 'quantity', { savedRecords: 'keep' }),
    ]),
  ),
];

/** What the tests of prices press and read, on one world. */
export function pricesWorld(w: ProofWorld) {
  let lines = 0;
  const item = (name: string, own: Json = {}) =>
    w.create('item', {
      sku: `I-${randomUUID().slice(0, 8)}`,
      name,
      base_unit: 'EA',
      ...typed(own),
    });
  /** Lists are shared by every company, so none is named. */
  const shared = async (of: string, values: Json, links: Json = {}) => {
    const recordId = randomUUID();
    await w.press(`${of}_create`, {
      recordId,
      values: Object.fromEntries(
        Object.entries(typed(values)).map(([key, value]) => [
          field(`${of}_${key}`),
          value,
        ]),
      ),
      relations: Object.fromEntries(
        Object.entries(links).map(([key, id]) => [
          relation(`${of}_${key}`),
          id,
        ]),
      ),
    });
    return recordId;
  };
  /** A list with its prices (from how many, the price, since when) and whom it
   * is for. */
  const priceList = async (
    name: string,
    {
      of,
      priority = '10',
      currency = 'CAD',
      prices,
      customers,
      from,
      to,
    }: {
      readonly of: string;
      readonly priority?: string;
      readonly currency?: string;
      readonly prices: readonly (readonly [string, string])[];
      readonly customers: readonly string[];
      readonly from?: string;
      readonly to?: string;
    },
  ) => {
    const list = await shared('price_list', {
      code: name,
      name: `${name} list`,
      currency,
      priority,
      status: `${N}option.price_list_status_active`,
    });
    const entries: string[] = [];
    for (const [minimum, price] of prices)
      entries.push(
        await shared(
          'price_list_entry',
          {
            item_id: of,
            minimum_quantity: minimum,
            unit_price: price,
            ...(from ? { valid_from: from } : {}),
            ...(to ? { valid_to: to } : {}),
          },
          { price_list: list },
        ),
      );
    for (const party of customers)
      await shared(
        'price_list_assignment',
        { party_id: party },
        { price_list: list },
      );
    return { list, entries };
  };
  const supplierPrice = (
    of: string,
    supplier: string,
    minimum: string,
    price: string,
    more: Json = {},
  ) =>
    w.create(
      SUPPLIER_PRICES,
      typed({
        name: 'Price',
        currency: 'CAD',
        price,
        from_quantity: minimum,
        ...more,
      }),
      { item: of, supplier },
    );
  const order = (
    party: string | undefined,
    day: string | undefined,
    currency = 'CAD',
    on = ORDERS,
  ) =>
    w.create(
      on,
      { name: 'Order', currency, ...(day ? { order_date: day } : {}) },
      party ? { [on === ORDERS ? 'customer' : 'supplier']: party } : {},
    );
  const line = (
    of: string,
    itemId: string,
    quantity: string,
    values: Json = {},
    on = LINES,
  ) => {
    lines += 1;
    return w.create(
      on,
      { line_number: String(lines), ...typed({ quantity, ...values }) },
      { parent: of, [on === PARTS ? 'part' : 'item']: itemId },
    );
  };
  /** Price, amount, and where the price comes from. */
  const shown = async (id: string, on = LINES) => {
    const { values } = await w.world.read(on, id);
    const at = (name: string) => values[field(`${on}_${name}`)];
    const cents = (value: unknown) =>
      value === null || value === undefined ? null : Number(value).toFixed(2);
    return [
      cents(at('price')),
      cents(at('amount')),
      (at('price_comes_from') ?? null) as string | null,
    ] as const;
  };
  const edit = (id: string, values: Json, on = LINES) =>
    w.edit(on, id, typed(values));
  return { item, priceList, supplierPrice, order, line, shown, edit };
}
