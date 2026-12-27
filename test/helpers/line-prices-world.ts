/** PRICE-LIST-ANY-1: what the tests of prices press and read, on one world. The
 * designs stand in `line-prices-fixture.ts`, which starts no database. */
import { randomUUID } from 'node:crypto';

import {
  LINES,
  ORDERS,
  PARTS,
  SUPPLIER_PRICES,
  field,
  relation,
} from './line-prices-fixture.js';
import type { ProofWorld } from './proof-world.js';
import { typed } from './starting-values-world.js';

type Json = Record<string, unknown>;
const N = 'northstar.app:';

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
