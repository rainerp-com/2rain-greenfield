// postgres-suite: postgres-665 (estimate 150 s)
/**
 * BILL-PRICE-1 on a bill type with sales tax: tax that is claimed back in full
 * stands apart from the goods, and the difference before tax follows them. Tax
 * that is not claimed back goes into the goods with it, and a part of an arrival
 * keeps its own tax (TAX-IN-COST-1). Every rate is invented (helpers/supplier-tax-world).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { BILLS, billPriceApplication } from '../helpers/bill-price-design.js';
import { PEOPLE, valueOf } from '../helpers/cost-home-world.js';
import { changed } from '../helpers/part-for-record-designs.js';
import { supplierTaxApplication } from '../helpers/supplier-tax-design.js';
import { supplierTaxShop } from '../helpers/supplier-tax-world.js';
import { T, withSupplierCredit } from '../helpers/supplier-credit-world.js';

test('BILL-PRICE-1: another price on a bill with sales tax', async (t) => {
  await withSupplierCredit(
    'bill-price-taxed',
    async (w) => {
      const s = await supplierTaxShop(w);
      const { op, draft, moved } = s;
      await w.setup!.enableIssue(op.takeOut);
      const worth = async (item: string) => {
        const value = await valueOf(w.runtime, PEOPLE.MANAGER, item);
        assert.ok(typeof value === 'object', String(value));
        return value.inventory_value;
      };

      await t.test(
        '10 at 12.00, billed at 13.00 with tax A claimed',
        async () => {
          const lot = await s.bought('10', '12');
          const bill = await draft(lot, '10', '13', '130', 'ONLY-A');
          assert.deepEqual(await moved(() => w.confirm(bill, op.issueBill)), {
            accrued_liability: 12000,
            inventory_asset: 1000,
            payable: -14300,
            tax_recoverable: 1300,
          });
          assert.equal(await worth(lot.itemId), 'CAD 130.00');
          await w.agree('taxed');
          // 4 back at 13.00, and the credit gives back 5.20 of the tax.
          const sent = await s.back(lot, '4');
          assert.deepEqual(
            await moved(async () =>
              w.confirm(await s.credit(sent, '4', '52'), op.issueCredit),
            ),
            { accrued_liability: -5200, payable: 5720, tax_recoverable: -520 },
          );
          assert.equal(await worth(lot.itemId), 'CAD 78.00');
          assert.equal(await w.agree('credited'), '0');
        },
      );

      await t.test(
        'its void takes back the tax and the difference',
        async () => {
          const lot = await s.bought('10', '12');
          const bill = await draft(lot, '10', '13', '130', 'ONLY-A');
          await w.confirm(bill, op.issueBill);
          assert.deepEqual(await moved(() => w.voidIt(T.bill, bill)), {
            accrued_liability: -12000,
            inventory_asset: -1000,
            payable: 14300,
            tax_recoverable: -1300,
          });
          await w.agree('void');
        },
      );

      await t.test(
        'tax not claimed back, and a part, each with its own tax',
        async () => {
          const lot = await s.bought('10', '12');
          // 78.00 with 7.80 claimed and 3.12 not: 6.00 and 3.12 to the goods.
          const six = await draft(lot, '6', '13', '78', 'BOTH');
          assert.deepEqual(await moved(() => w.confirm(six, op.issueBill)), {
            accrued_liability: 7200,
            inventory_asset: 912,
            payable: -8892,
            tax_recoverable: 780,
          });
          const four = await draft(lot, '4', '13', '52', 'ONLY-A');
          assert.deepEqual(await moved(() => w.confirm(four, op.issueBill)), {
            accrued_liability: 4800,
            inventory_asset: 400,
            payable: -5720,
            tax_recoverable: 520,
          });
          assert.equal(await worth(lot.itemId), 'CAD 133.12');
          await w.agree('two parts');
        },
      );
    },
    true,
    billPriceApplication(
      changed(supplierTaxApplication().authored, {
        kind: 'declareStockCosts',
        entity: BILLS,
        billPrice: true,
      }),
    ),
  );
});
