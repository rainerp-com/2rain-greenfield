// postgres-suite: postgres-696 (estimate 230 s)
/**
 * BATCH-277: PRICE-LIST-ANY-1 and BILL-PRICE-1 in one company. The order starts
 * from what this supplier asks (12.00), the goods come in at that, and the bill
 * says 13.00: the difference follows the goods, and nobody's price changes.
 * Every expected cent is worked out here, never by the code.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billPriceApplication,
  billPriceDesign,
} from '../helpers/bill-price-design.js';
import { withBillPrice } from '../helpers/bill-price-world.js';
import { SUPPLIER_PRICES } from '../helpers/line-prices-fixture.js';
import { changed, type Json } from '../helpers/part-for-record-designs.js';
import { T } from '../helpers/supplier-credit-world.js';

const N = 'northstar.app:';
const LINES = `${T.order}_lines`;

const design = (): Json =>
  changed(billPriceDesign(), {
    kind: 'declareStartingValue',
    entity: `${N}entity.${LINES}`,
    fieldId: `${N}field.${LINES}_unit_price`,
    from: `supplierPrices ${N}relation.${LINES}_product`,
    quantityField: `${N}field.${LINES}_ordered`,
    whose: `${N}relation.${T.order}_supplier`,
    day: 'today',
  });

test('BATCH-277: ordered at the supplier’s own price, billed dearer', async () => {
  await withBillPrice(
    'batch-277-supplier-price',
    async (w) => {
      const other = await w.supplier('BIRCH');
      const item = await w.item('VALVE');
      const asks = (supplier: string, price: string) =>
        w.create(
          SUPPLIER_PRICES,
          { name: 'Price', currency: 'CAD', price, from_quantity: '1' },
          { item, supplier },
        );
      const prices = [
        await asks(w.supplierId, '12'),
        await asks(other, '11.5'),
      ];
      const listed = async () =>
        Promise.all(
          prices.map(async (id) =>
            Number(
              (await w.world.read(SUPPLIER_PRICES, id)).values[
                `${N}field.${SUPPLIER_PRICES}_price`
              ],
            ),
          ),
        );
      /** An order of these goods, its price left empty. */
      const ordered = async (supplier: string, quantity: string) => {
        const order = await w.create(
          T.order,
          { name: 'Order', currency: 'CAD' },
          { location: w.location, supplier },
        );
        const line = await w.create(
          LINES,
          {
            line_number: '1',
            description: 'Goods',
            ordered: quantity,
            unit: 'EA',
            amount: '0',
          },
          { parent: order, product: item },
        );
        const { values } = await w.world.read(LINES, line);
        const at = (name: string) => values[`${N}field.${LINES}_${name}`];
        return {
          order,
          line,
          price: [Number(at('unit_price')), at('unit_price_comes_from')],
        };
      };

      const made = await ordered(w.supplierId, '10');
      assert.deepEqual(made.price, [12, 'Price of this supplier']);
      await w.move(T.order, made.order, 'open');
      const bought = await w.arrived(
        {
          order: made.order,
          orderLines: [made.line],
          receipt: made.order,
          lines: [],
          supplierId: w.supplierId,
          itemId: item,
        },
        '10',
        String(made.price[0]),
      );
      assert.deepEqual(await w.told(item), ['10', 'CAD 120.00', 'CAD 12']);

      // 4 leave for a job: 48.00 there, 72.00 on the six that stay.
      const job = await w.takeOut(item, '4');
      assert.equal(await w.onRecord(job), 4800);
      assert.deepEqual(await w.told(item), ['6', 'CAD 72.00', 'CAD 12']);

      // 10 x 13.00 = 130.00: 6.00 more on the six, 4.00 more on what left.
      let bill = '';
      assert.deepEqual(
        await w.changed(async () => {
          ({ bill } = await w.billed(bought, '10', '13'));
        }),
        {
          accrued_liability: 12000,
          cost_of_sales: 400,
          inventory_asset: 600,
          payable: -13000,
        },
      );
      assert.deepEqual(await w.told(item), ['6', 'CAD 78.00', 'CAD 13']);
      assert.equal(await w.onRecord(job), 5200);
      assert.equal(await w.agree('billed at 13.00'), '0');

      // Of a supplier who gives no price the person types it: the bill is
      // compared with it later, so the order never stands without one.
      await assert.rejects(
        ordered(await w.supplier('CEDAR'), '3'),
        /No price of this supplier in CAD, and this field must be filled\. Type the value yourself\./u,
      );

      // One with more places than the field keeps is refused as well, and the
      // refusal tells neither the figure nor its list: who presses may be
      // somebody from whom the price is hidden.
      const elm = await w.supplier('ELM');
      await asks(elm, '0.125');
      await assert.rejects(ordered(elm, '3'), (error: Error) => {
        assert.doesNotMatch(
          error.message,
          /0\.125|Price of this supplier/u,
          'a refusal tells a price that may be hidden',
        );
        assert.match(
          error.message,
          /The price has more decimal places than this field keeps, and this field must be filled/u,
        );
        return true;
      });

      // A price that is there no more: 10 to 12 pieces is refused whole, for
      // the old price is not kept in silence and nobody typed another.
      const dogwood = await w.supplier('DOGWOOD');
      const once = await asks(dogwood, '9');
      const { line, price } = await ordered(dogwood, '10');
      assert.deepEqual(price, [9, 'Price of this supplier']);
      const saved = async (of: string, id: string) => ({
        recordId: id,
        expectedRevision: (await w.world.read(of, id)).revision,
      });
      const gone = await w.world.invoke(
        `${SUPPLIER_PRICES}_archive`,
        await saved(SUPPLIER_PRICES, once),
      );
      assert.equal(gone.outcome, 'succeeded');
      const twelve = async (more: Record<string, string> = {}) =>
        w.world.invoke(`${LINES}_update`, {
          ...(await saved(LINES, line)),
          patch: Object.fromEntries(
            Object.entries({ ordered: '12', ...more }).map(([name, value]) => [
              `${N}field.${LINES}_${name}`,
              value,
            ]),
          ),
        });
      const stands = async () => {
        const { values } = await w.world.read(LINES, line);
        return ['ordered', 'unit_price'].map((name) =>
          Number(values[`${N}field.${LINES}_${name}`]),
        );
      };
      await assert.rejects(twelve(), /Type the value yourself\./u);
      assert.deepEqual(await stands(), [10, 9]);
      assert.equal((await twelve({ unit_price: '9.5' })).outcome, 'succeeded');
      assert.deepEqual(await stands(), [12, 9.5]);

      // Neither supplier's price moved, and the next orders start from them.
      assert.deepEqual(await listed(), [12, 11.5]);
      assert.deepEqual((await ordered(w.supplierId, '3')).price, [
        12,
        'Price of this supplier',
      ]);
      assert.deepEqual((await ordered(other, '3')).price, [
        11.5,
        'Price of this supplier',
      ]);

      // The bill void: as before it, and the prices as they were.
      await w.voidIt(T.bill, bill);
      assert.deepEqual(await w.told(item), ['6', 'CAD 72.00', 'CAD 12']);
      assert.equal(await w.onRecord(job), 4800);
      assert.equal(await w.agree('void'), '0');
      assert.deepEqual(await listed(), [12, 11.5]);
    },
    billPriceApplication(design()),
  );
});
