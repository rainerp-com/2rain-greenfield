// postgres-suite: postgres-309 (estimate 359 s)
/**
 * THREE-IN-ONE-1, distribution: a copy of the configured company (sales,
 * repair and rental in one application, owner-built record types only) buys
 * at cost, ships an order in two parts, invoices each and is paid for one.
 * The owner presses every step on the signed-in staff pages. At the end the
 * pages, the ledger and the stored movements agree to the cent. Goods coming
 * back are in `three-in-one-goods-back`.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import {
  clickedDocument,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { accountsInCompany } from '../helpers/line-account-beside.js';
import { minuteAfter } from '../helpers/owner-clicks-distribution.js';
import {
  applyTo,
  billShipment,
  buy,
  issue,
  issueDraftInvoice,
  money,
  move,
  newItem,
  newParty,
  ownList,
  setUpCompany,
  stockOf,
  task,
  trialBalance,
  withThreeInOne,
  type Shop,
} from '../helpers/three-in-one.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const ITEM = 'Seal kit';

test('one configured company buys, ships in parts, invoices and collects', async (t) => {
  await withThreeInOne(t, async (shop) => {
    const { f, o, mark } = shop;
    await setUpCompany(shop, ['sale']);
    await newItem(o, { sku: 'PART-AX19', name: ITEM });
    await newParty(o, 'S-01', 'Supplier A');
    await newParty(o, 'C-01', 'Customer A');
    mark('company, item and parties');

    // Seven at CAD 2.50; ten are ordered.
    const first = await buy(o, {
      name: 'Lot 1',
      item: ITEM,
      quantity: '7',
      cost: '2.5',
    });
    assert.deepEqual(await stockOf(o, ITEM), {
      onHand: '7',
      owed: '0',
      value: 'CAD 17.50',
    });
    await ownList(o, 'Sales orders');
    await o.press('New');
    await o.fill('Name', 'Order 1');
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.fill('Line 1 description', 'Seal kits');
    await o.fill('Line 1 ordered', '10');
    await o.fill('Line 1 unit price', '5');
    await o.fill('Line 1 amount', '50');
    await o.choose('Line 1 product', 'Seal', ITEM);
    await o.press('Save draft');
    await move(o, 'Open');
    const orderId = o.record();
    // QUANTITY-1: the page a person reads beside the line's one account.
    const beside = async (bill: string | null) => {
      const [account] = await accountsInCompany(
        f,
        `northstar.app:entity.${TYPES.order}`,
        orderId,
      );
      await ownList(o, 'Sales orders');
      await o.open('Order 1');
      const [row] = (await o.table('Order lines taken and still owed')).rows;
      assert.deepEqual(row!.slice(2), [
        account!.asked.quantity,
        account!.taken.quantity,
        account!.putBack.quantity,
        account!.toTake.quantity,
      ]);
      // A typed bill names no line; one "Bill lines" made bills it whole.
      assert.equal(account!.toBill.quantity, bill);
      assert.equal(
        account!.billed.quantity === null && account!.billed.why,
        bill === null ? 'billedWhole' : false,
      );
    };
    await beside('0');
    mark('bought and ordered');

    // Ship the seven that are there, then the rest from a dearer lot.
    const part = await ship(shop, '7', 'CAD -17.50');
    assert.deepEqual(await stockOf(o, ITEM), {
      onHand: '0',
      owed: '3',
      value: '0.00',
    });
    const { record: billOne } = await billShipment(
      o,
      'Order 1, first shipment',
      '35',
      ITEM + ' to be returned',
    );
    await beside('7');
    const shippedAt = Date.now();
    const second = await buy(o, {
      name: 'Lot 2',
      item: ITEM,
      quantity: '5',
      cost: '3.1',
      receivedAt: () => minuteAfter(shippedAt),
    });
    const rest = await ship(shop, '3', 'CAD -9.30');
    const { record: billTwo } = await billShipment(
      o,
      'Order 1, second shipment',
      '15',
      ITEM,
    );
    await beside('10');
    mark('shipped in two parts and invoiced');

    const payment = await money(o, 'Customer payments', {
      name: 'Transfer 1',
      customer: 'Customer A',
      amount: '35',
    });
    await issue(o);
    await applyTo(
      o,
      'Order 1, first shipment · INV-000001 · CAD 35.00',
      '35.00',
    );
    mark('paid');

    // The books: 2 on hand at 3.10; one invoice of 15 is unpaid.
    assert.deepEqual(await stockOf(o, ITEM), {
      onHand: '2',
      owed: '0',
      value: 'CAD 6.20',
    });
    assert.deepEqual(await trialBalance(o), [
      ['1050', 'Undeposited funds', '35.00', '0.00'],
      ['1100', 'Accounts receivable', '15.00', '0.00'],
      ['1200', 'Inventory', '6.20', '0.00'],
      ['2400', 'Accrued liabilities', '0.00', '33.00'],
      ['4000', 'Revenue', '0.00', '50.00'],
      ['5000', 'Cost of sales', '26.80', '0.00'],
    ]);
    assert.deepEqual(await stockMovements(f), [
      { record: first, quantity: '7', value: '17.5' },
      { record: part, quantity: '-7', value: '-17.5' },
      { record: second, quantity: '5', value: '15.5' },
      { record: rest, quantity: '-3', value: '-9.3' },
    ]);
    assert.deepEqual(await netByRole(f), {
      accrued_liability: '-3300',
      cost_of_sales: '2680',
      inventory_asset: '620',
      receivable: '1500',
      revenue: '-5000',
      undeposited_funds: '3500',
    });
    assert.deepEqual(
      [
        await clickedDocument(f, TYPES.invoice, billOne),
        await clickedDocument(f, TYPES.invoice, billTwo),
        await clickedDocument(f, TYPES.payment, payment),
      ],
      [
        { state: 'settled', number: 'INV-000001', balance: '0' },
        { state: 'open', number: 'INV-000002', balance: '15' },
        { state: 'settled', number: 'RCPT-000001', balance: '0' },
      ],
    );
    mark('books and stock agree');

    // Gap D3: a typed invoice is not tied to its shipment, so "Bill lines"
    // still drafts the whole order again: CAD 50 on top of the CAD 50 billed.
    // BILL-TAKEN-1 changes this; then this block says what happens instead.
    await ownList(o, 'Sales orders');
    await o.open('Order 1');
    await task(o, 'Bill lines');
    const again = await issueDraftInvoice(o, 'Customer A');
    assert.equal(again.rows[0]!.at(-2), '50.00');
    assert.equal((await netByRole(f)).revenue, '-10000');
    await beside(null);
    mark('billed twice');
  });
});

/** A slip for `quantity` of what the order still needs, then confirmed. */
async function ship({ o }: Shop, quantity: string, value: string) {
  await ownList(o, 'Sales orders');
  await o.open('Order 1');
  const left = (await o.table('Order lines taken and still owed')).rows[0]!.at(
    -1,
  )!;
  await task(o, 'Take order lines from stock', {
    [`Line 1 · ${ITEM} · ${left} EA left to take`]: quantity,
  });
  await o.openRow('Order 1/', 'Ready');
  const slip = o.record();
  await o.press('Take from stock');
  const [row] = (await o.preview()).rows;
  assert.deepEqual([row?.[2], row?.at(-2)], [quantity, value]);
  await o.press('Confirm Take from stock');
  assert.match(await o.text(), /Take from stock complete\./u);
  return slip;
}
