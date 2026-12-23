// postgres-suite: postgres-233 (estimate 230 s)
/**
 * THREE-IN-ONE-1, goods back: in its own copy of the configured company, a
 * shipment that was invoiced and paid comes back whole, at the cost it left
 * at, and its money goes back. The owner presses every step.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import {
  clickedDocument,
  companyToday,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { minuteAfter } from '../helpers/owner-clicks-distribution.js';
import {
  applyTo,
  buy,
  issue,
  issueDraftInvoice,
  issueFrom,
  money,
  move,
  newItem,
  newParty,
  ownList,
  sell,
  setUpCompany,
  shipWhole,
  stockOf,
  takeBack,
  task,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const ITEM = 'Seal kit';

test('a shipment comes back at what it left at and its money goes back', async (t) => {
  await withThreeInOne(t, async (shop) => {
    const { f, o, page, mark } = shop;
    await setUpCompany(shop, ['sale', 'saleBack']);
    await newItem(o, { sku: 'PART-AX19', name: ITEM });
    await newParty(o, 'S-01', 'Supplier A');
    await newParty(o, 'C-01', 'Customer A');
    await buy(o, { name: 'Lot 1', item: ITEM, quantity: '9', cost: '2.5' });
    const order = await sell(o, {
      name: 'Order 1',
      item: ITEM,
      quantity: '7',
      price: '5',
    });
    const slip = await shipWhole(o, order);
    // A dearer lot after it: the average cost is no longer 2.50.
    await buy(o, {
      name: 'Lot 2',
      item: ITEM,
      quantity: '2',
      cost: '3.1',
      receivedAt: () => minuteAfter(Date.now()),
    });
    await o.visit(order);
    await task(o, 'Bill lines');
    const invoice = await issueDraftInvoice(o, 'Customer A', 'Order 1, whole');
    const payment = await money(o, 'Customer payments', {
      name: 'Transfer 1',
      customer: 'Customer A',
      amount: '35',
    });
    await issue(o);
    await applyTo(o, `Order 1, whole · ${invoice.number} · CAD 35.00`, '35.00');
    mark('bought, shipped, billed and paid');

    await takeBack(o, slip, 'CAD 17.50');
    // Gap D4: what came back counts as owed to the customer again until a
    // person closes the order.
    assert.equal((await stockOf(o, ITEM)).owed, '7');
    await o.visit(order);
    await move(o, 'Close');
    // CREDIT-PART-1: the invoice line is credited, not the payment undone and
    // the invoice voided (`three-in-one-together` still does that). The invoice
    // is paid, so the credit is the customer's, and it is paid back from it.
    // PLACE FOR RETURN-PART-1 slice 3: a confirmed return offers this credit
    // with its lines and amounts filled in; here they are typed.
    // What the invoice calls the line is what the credit's picker calls it.
    await o.visit(invoice.address);
    const line = (await o.tables())
      .flatMap((table) => table.rows.flat())
      .find((cell) => cell.includes('Goods of Order 1'));
    assert.ok(line, 'the invoice does not name the order line it bills');
    await ownList(o, 'Credit notes');
    await o.press('New');
    await o.fill('Name', 'Kits back');
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', companyToday());
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.choose('Invoice', 'whole', 'Order 1, whole');
    await o.fill('Line 1 item', ITEM);
    await o.fill('Line 1 amount', '35');
    await o.choose('Line 1 invoice line', 'Goods of', line);
    await o.press('Save draft');
    const credit = o.record();
    assert.deepEqual(
      (await issue(o)).rows.map((row) => [row[0], row.at(-2), row.at(-1)]),
      [
        ['1100 Accounts receivable', '', '35.00'],
        ['4000 Revenue', '35.00', ''],
      ],
      'the credit does not reverse the accounts of the invoice',
    );
    const refund = await money(o, 'Credit refunds', {
      name: 'Refund 1',
      customer: 'Customer A',
      amount: '35',
    });
    await issueFrom(o, page, 'Kits back · CN-000001');
    mark('returned and refunded');

    // 11 on hand: 9 at 2.50 and 2 at 3.10.
    assert.deepEqual(await stockOf(o, ITEM), {
      onHand: '11',
      owed: '0',
      value: 'CAD 28.70',
    });
    assert.deepEqual(await trialBalance(o), [
      ['1010', 'Bank', '0.00', '35.00'],
      ['1050', 'Undeposited funds', '35.00', '0.00'],
      ['1200', 'Inventory', '28.70', '0.00'],
      ['2400', 'Accrued liabilities', '0.00', '28.70'],
    ]);
    assert.deepEqual(
      (await stockMovements(f)).map((one) => [one.quantity, one.value]),
      [
        ['9', '22.5'],
        ['-7', '-17.5'],
        ['2', '6.2'],
        ['7', '17.5'],
      ],
    );
    assert.deepEqual(await netByRole(f), {
      accrued_liability: '-2870',
      cash: '-3500',
      cost_of_sales: '0',
      inventory_asset: '2870',
      receivable: '0',
      revenue: '0',
      undeposited_funds: '3500',
    });
    assert.deepEqual(
      [
        await clickedDocument(f, TYPES.invoice, invoice.record),
        await clickedDocument(f, TYPES.payment, payment),
        await clickedDocument(f, TYPES.credit, credit),
        await clickedDocument(f, TYPES.creditRefund, refund),
      ],
      [
        { state: 'settled', number: 'INV-000001', balance: '0' },
        { state: 'settled', number: 'RCPT-000001', balance: '0' },
        { state: 'settled', number: 'CN-000001', balance: '0' },
        { state: 'settled', number: 'CRF-000001', balance: '0' },
      ],
    );
    mark('books and stock agree');
  });
});
