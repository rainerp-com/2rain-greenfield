// postgres-suite: postgres-851 (estimate 240 s)
/**
 * TAX-IN-COST-1, what the read of the code found of goods that go back: a cent of
 * tax no line of a credit weighs for, an arrival billed twice of which one bill
 * has tax, and the last goods of an item, over the cents of rounding. Tax B is
 * 7 % and not claimed back; every expected cent is worked out here.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { T } from '../helpers/supplier-credit-world.js';
import { withTaxInCost } from '../helpers/tax-in-cost-world.js';

test('TAX-IN-COST-1: goods that go back, to the last cent', async (t) => {
  await withTaxInCost('tax-in-cost-back', async (w) => {
    const { operation: op, changed, told, taxed } = w;
    const turned = (legs: Record<string, number>) =>
      Object.fromEntries(Object.entries(legs).map(([k, v]) => [k, -v]));
    /** Issues the credit of these returned goods and says what it booked. */
    const credited = async (
      sent: Awaited<ReturnType<typeof w.back>>,
      quantity: string,
      amount: string,
    ) => {
      const id = await w.credit(sent, quantity, amount);
      return { id, legs: await changed(() => w.confirm(id, op.issueCredit)) };
    };

    /** What the database lets a return of one line leave at, if its share were `minor`. */
    const lastBy = async (sent: string, minor: number, billed = true) =>
      (
        await w.scoped<{ minor: string }>(
          `SELECT jsonb_path_query(north_star_internal.stock_return_last($1,m.transaction_id,'CAD',
              jsonb_build_object(m.movement_id,jsonb_build_object('billed',$3::boolean,'minor',$4::numeric))),'$.*.minor')::text AS minor
             FROM platform.inventory_movement_facts m WHERE m.source_record_id=$2`,
          [COMPANY, sent, billed, minor],
        )
      )[0]!.minor;
    const TAX_STAYS =
      /such as freight, or tax that is not claimed back, stands on goods of this item\./u;
    /** 10 came; 3 are used, one of them twice, and 2 go back before the bill of
     * 8 with tax B: seven movements. Of the tax 3/10 goes with the 3, so the 5
     * left hold more of it than their 5/8. */
    const manyMoves = async (name: string, price: string, amount: string) => {
      const item = await w.item(name);
      const lot = await w.lot(item, '10', price);
      await w.putBack(w.slipOf(await w.takeOut(item, '1')));
      for (let i = 0; i < 3; i += 1) await w.takeOut(item, '1');
      for (let i = 0; i < 2; i += 1) await w.back(lot, '1');
      await w.confirm(
        await taxed(lot, '8', price, amount, 'JUST-B'),
        op.issueBill,
      );
      return { item, lot };
    };

    // 50.00 claimed in full: tax 3.50. 53.50 claimed by half: tax 3.745. The bill
    // has 7.25 of tax, 5.37 claimed and 1.88 not, all of it on the second line.
    for (const order of ['half first', 'whole first'] as const)
      await t.test(`a cent no line weighs for, ${order}`, async () => {
        const whole = await w.lot(await w.item(`WHOLE-${order}`), '2', '25');
        const half = await w.lot(await w.item(`HALF-${order}`), '2', '26.75');
        const bill = await w.billOf([
          { of: whole, quantity: '2', price: '25', code: 'HALF-WHOLE' },
          { of: half, quantity: '2', price: '26.75', code: 'JUST-HALF' },
        ]);
        assert.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
          accrued_liability: 10350,
          inventory_asset: 188,
          payable: -11075,
          tax_recoverable: 537,
        });
        const steps =
          order === 'half first'
            ? ([
                [
                  half,
                  '53.5',
                  {
                    accrued_liability: -5538,
                    payable: 5725,
                    purchase_price_variance: 1,
                    tax_recoverable: -188,
                  },
                ],
                // 3.49 is left as claimed, so 0.01 of the 3.50 is not.
                [
                  whole,
                  '50',
                  {
                    accrued_liability: -5000,
                    payable: 5350,
                    purchase_price_variance: -1,
                    tax_recoverable: -349,
                  },
                ],
              ] as const)
            : ([
                [
                  whole,
                  '50',
                  {
                    accrued_liability: -5000,
                    payable: 5350,
                    tax_recoverable: -350,
                  },
                ],
                [
                  half,
                  '53.5',
                  {
                    accrued_liability: -5538,
                    payable: 5725,
                    tax_recoverable: -187,
                  },
                ],
              ] as const);
        for (const [lot, amount, legs] of steps) {
          const sent = await w.back(lot, '2');
          const credit = await credited(sent, '2', amount);
          assert.deepEqual(credit.legs, legs);
          assert.deepEqual(
            await changed(() => w.voidIt(T.credit, credit.id)),
            turned(legs),
          );
          assert.deepEqual((await credited(sent, '2', amount)).legs, legs);
        }
        assert.equal(await w.agree(order), '0');
      });

    await t.test('10 at 12.50 with 8.75, 1 used: 9 go back', async () => {
      const item = await w.item('NINE');
      const lot = await w.lot(item, '10', '12.5');
      await w.confirm(
        await taxed(lot, '10', '12.5', '125', 'JUST-B'),
        op.issueBill,
      );
      await w.takeOut(item, '1');
      // 13.375 leaves as 13.38; nine tenths of the bill are 120.375, so 120.38.
      assert.equal((await told(item))[1], 'CAD 120.37');
      let sent!: Awaited<ReturnType<typeof w.back>>;
      assert.deepEqual(
        await changed(async () => {
          sent = await w.back(lot, '9');
        }),
        { accrued_liability: 12037, inventory_asset: -12037 },
      );
      assert.deepEqual(await told(item), ['0', '0.00', null]);
      const { id, legs } = await credited(sent, '9', '112.5');
      assert.deepEqual(legs, {
        accrued_liability: -12037,
        payable: 12038,
        purchase_price_variance: -1,
      });
      assert.deepEqual(
        await changed(() => w.voidIt(T.credit, id)),
        turned(legs),
      );
      assert.deepEqual((await credited(sent, '9', '112.5')).legs, legs);
      assert.equal(await w.agree('nine'), '0');

      // The database's own line: one movement since the arrival, so one cent.
      const last = (minor: number, billed = true) =>
        lastBy(sent.id, minor, billed);
      assert.equal(await last(-12038), '-12037');
      assert.equal(await last(-12036), '-12037');
      assert.equal(
        await last(-12039),
        '-12039',
        'two cents were taken for the rounding of one movement',
      );
      assert.equal(await last(-12038, false), '-12038', 'not billed yet');
    });

    await t.test('8 of the 10 go back, then the ninth', async () => {
      const item = await w.item('EIGHTNINE');
      const lot = await w.lot(item, '10', '12.5');
      await w.confirm(
        await taxed(lot, '10', '12.5', '125', 'JUST-B'),
        op.issueBill,
      );
      await w.takeOut(item, '1');
      for (const cents of [10700, 1337])
        assert.deepEqual(
          await changed(() => w.back(lot, cents === 1337 ? '1' : '8')),
          { accrued_liability: cents, inventory_asset: -cents },
        );
      assert.deepEqual(await told(item), ['0', '0.00', null]);
    });

    await t.test('8 at 19.99, 4 used: the other 4 go back', async () => {
      const item = await w.item('FOUR');
      const lot = await w.lot(item, '8', '19.99');
      await w.confirm(
        await taxed(lot, '8', '19.99', '159.92', 'JUST-B'),
        op.issueBill,
      );
      await w.takeOut(item, '4');
      // 171.11 in all: 85.555 leaves as 85.56.
      assert.equal((await told(item))[1], 'CAD 85.55');
      let sent!: Awaited<ReturnType<typeof w.back>>;
      assert.deepEqual(
        await changed(async () => {
          sent = await w.back(lot, '4');
        }),
        { accrued_liability: 8555, inventory_asset: -8555 },
      );
      assert.deepEqual((await credited(sent, '4', '79.96')).legs, {
        accrued_liability: -8555,
        payable: 8556,
        purchase_price_variance: -1,
      });
    });

    await t.test('two lines of one arrival, the last of both', async () => {
      const item = await w.item('TWOLINES');
      const lot = await w.buy(w.supplierId, item, [
        { quantity: '6', cost: '12.5' },
        { quantity: '4', cost: '12.5' },
      ]);
      const bill = await w.draftBill(lot, [
        { quantity: '6', price: '12.5', amount: '75', code: 'JUST-B' },
        { quantity: '4', price: '12.5', amount: '50', code: 'JUST-B' },
      ]);
      await w.confirm(bill, op.issueBill);
      await w.takeOut(item, '1');
      // 80.25 and 40.125: 120.38 again, and 120.37 is there.
      const sent = await w.draftReturn(lot, [
        { line: 0, quantity: '6' },
        { line: 1, quantity: '3' },
      ]);
      assert.deepEqual(await changed(() => w.confirm(sent.id, op.sendBack)), {
        accrued_liability: 12037,
        inventory_asset: -12037,
      });
      assert.deepEqual(await told(item), ['0', '0.00', null]);
    });

    await t.test('0.50 is no rounding: refused, with its way out', async () => {
      const item = await w.item('MORE');
      const lot = await w.lot(item, '10', '12');
      await w.takeOut(item, '3');
      await w.back(lot, '2');
      await w.confirm(
        await taxed(lot, '8', '12', '96', 'JUST-B'),
        op.issueBill,
      );
      // 2.02 of the 6.72 went to the 3; the 5 left would go back at 64.20.
      assert.deepEqual(await told(item), ['5', 'CAD 64.70', 'CAD 12.94']);
      const five = await w.draftReturn(lot, [{ quantity: '5' }]);
      const before = await w.balances();
      await assert.rejects(
        w.confirm(five.id, op.sendBack),
        /such as freight, or tax that is not claimed back, stands on goods of this item\..*take the goods out as used goods, .* as an ordinary credit note\. For the tax that is the way out, and its bill stays as it is\./u,
      );
      assert.deepEqual(await w.balances(), before);
      assert.deepEqual(await changed(() => w.takeOut(item, '5')), {
        cost_of_sales: 6470,
        inventory_asset: -6470,
      });
      assert.deepEqual(await told(item), ['0', '0.00', null]);
    });

    await t.test('0.05 after seven movements still goes', async () => {
      const { item, lot } = await manyMoves('CEILING', '1.2', '9.6');
      // Tax 0.67: 0.20 went with the 3, 0.47 is here; the bill's 5/8 are 0.42.
      assert.deepEqual((await told(item)).slice(0, 2), ['5', 'CAD 6.47']);
      let sent!: Awaited<ReturnType<typeof w.back>>;
      assert.deepEqual(
        await changed(async () => {
          sent = await w.back(lot, '5');
        }),
        { accrued_liability: 647, inventory_asset: -647 },
      );
      assert.deepEqual((await credited(sent, '5', '6')).legs, {
        accrued_liability: -647,
        payable: 642,
        purchase_price_variance: 5,
      });
      assert.deepEqual(await told(item), ['0', '0.00', null]);
      await w.agree('five cents');
      // The database's own line, where seven movements would allow seven cents.
      assert.equal(await lastBy(sent.id, -642), '-647');
      assert.equal(await lastBy(sent.id, -652), '-647');
      for (const six of [-641, -653])
        assert.equal(
          await lastBy(sent.id, six),
          String(six),
          'six cents were taken for rounding',
        );
    });

    await t.test('0.06 after seven movements is refused', async () => {
      const { item, lot } = await manyMoves('OVER', '1.43', '11.44');
      // Tax 0.80: 0.24 went with the 3, 0.56 is here; the bill's 5/8 are 0.50.
      assert.deepEqual((await told(item)).slice(0, 2), ['5', 'CAD 7.71']);
      const five = await w.draftReturn(lot, [{ quantity: '5' }]);
      const before = await w.balances();
      await assert.rejects(w.confirm(five.id, op.sendBack), TAX_STAYS);
      assert.deepEqual(await w.balances(), before);
    });

    await t.test('0.03 on each of two items: not in one return', async () => {
      const [one, two] = [await w.item('PAIR-1'), await w.item('PAIR-2')];
      const lot = await w.buy(w.supplierId, one, [
        { quantity: '10', cost: '0.75' },
        { quantity: '10', cost: '0.75', item: two },
      ]);
      for (const item of [one, two])
        for (let i = 0; i < 3; i += 1) await w.takeOut(item, '1');
      const both = (quantity: string) =>
        w.draftReturn(lot, [
          { line: 0, quantity },
          { line: 1, quantity },
        ]);
      await w.confirm((await both('2')).id, op.sendBack);
      const line = {
        quantity: '8',
        price: '0.75',
        amount: '6',
        code: 'JUST-B',
      };
      await w.confirm(
        await w.draftBill(lot, [line, { ...line, item: two }]),
        op.issueBill,
      );
      // Tax 0.42 each: 0.13 went, 0.29 is here; the bill's 5/8 are 0.26.
      for (const item of [one, two])
        assert.deepEqual((await told(item)).slice(0, 2), ['5', 'CAD 4.04']);
      const together = await both('5');
      const before = await w.balances();
      await assert.rejects(w.confirm(together.id, op.sendBack), TAX_STAYS);
      assert.deepEqual(await w.balances(), before);
      await w.dropReturn(together);
      for (const at of [0, 1]) {
        const alone = await w.draftReturn(lot, [{ line: at, quantity: '5' }]);
        assert.deepEqual(
          await changed(() => w.confirm(alone.id, op.sendBack)),
          { accrued_liability: 404, inventory_asset: -404 },
        );
      }
      await w.agree('two items');
    });

    await t.test('two bills, only the second has tax', async () => {
      const item = await w.item('TWOBILLS');
      const lot = await w.lot(item, '10', '12');
      await w.confirm(await taxed(lot, '6', '12', '72', 'NONE'), op.issueBill);
      assert.deepEqual(
        await changed(async () =>
          w.confirm(await taxed(lot, '4', '12', '48', 'A-AND-B'), op.issueBill),
        ),
        {
          accrued_liability: 4800,
          inventory_asset: 336,
          payable: -5376,
          tax_recoverable: 240,
        },
      );
      const before = await w.balances();
      const eight = await w.draftReturn(lot, [{ quantity: '8' }]);
      await assert.rejects(
        w.confirm(eight.id, op.sendBack),
        /Send back at most 6 on this line, and the rest on another return after it\./u,
      );
      assert.deepEqual(await w.balances(), before);
      await w.dropReturn(eight);
      // The goods leave at the mean of both bills, 12.336 each; each credit gives
      // back the tax of its own bill, and the last one leaves no difference.
      for (const [quantity, amount, cents, legs] of [
        ['6', '72', 7402, { payable: 7200, purchase_price_variance: 202 }],
        [
          '2',
          '24',
          2467,
          {
            payable: 2688,
            purchase_price_variance: -101,
            tax_recoverable: -120,
          },
        ],
        [
          '2',
          '24',
          2467,
          {
            payable: 2688,
            purchase_price_variance: -101,
            tax_recoverable: -120,
          },
        ],
      ] as const) {
        let sent!: Awaited<ReturnType<typeof w.back>>;
        assert.deepEqual(
          await changed(async () => {
            sent = await w.back(lot, quantity);
          }),
          { accrued_liability: cents, inventory_asset: -cents },
        );
        assert.deepEqual((await credited(sent, quantity, amount)).legs, {
          accrued_liability: -cents,
          ...legs,
        });
      }
      assert.deepEqual(await told(item), ['0', '0.00', null]);
      await w.agree('two bills');
    });
  });
});
