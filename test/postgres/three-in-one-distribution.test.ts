// postgres-suite: postgres-210 (estimate 250 s)
/**
 * THREE-IN-ONE-1, distribution: the configured company (sales, repair and
 * rental in one application, owner-built record types only) buys at cost,
 * ships an order in two parts, invoices, is paid, and takes one shipment
 * back. The owner does it all on the signed-in staff pages. At the end the
 * pages, the ledger and the stored movements agree to the cent.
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
  issueFrom,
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

test('one configured company buys, ships in parts, invoices, collects and takes a return', async (t) => {
  await withThreeInOne(t, async (shop) => {
    const { f, o, page, mark } = shop;
    await setUpCompany(shop, ['sale', 'saleBack']);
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
    mark('bought and ordered');

    // Ship the seven that are there, then the rest from a dearer lot.
    const part = await ship(shop, '7', 'CAD -17.50');
    assert.deepEqual(await stockOf(o, ITEM), {
      onHand: '0',
      owed: '3',
      value: '0.00',
    });
    const billOne = await billShipment(
      shop,
      'Order 1, first shipment',
      '35',
      ITEM + ' to be returned',
    );
    const shippedAt = Date.now();
    const second = await buy(o, {
      name: 'Lot 2',
      item: ITEM,
      quantity: '5',
      cost: '3.1',
      receivedAt: () => minuteAfter(shippedAt),
    });
    const rest = await ship(shop, '3', 'CAD -9.30');
    const billTwo = await billShipment(shop, 'Order 1, second shipment', '15');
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

    // The first shipment comes back at the CAD 17.50 it left at.
    await ownList(o, 'Sales orders');
    await o.open('Order 1');
    await o.openRow('Order 1/1');
    assert.equal(o.record(), part);
    await task(o, 'Prepare return');
    await o.press('Open return');
    const back = o.record();
    await o.press('Put back in stock');
    assert.equal(
      (await o.preview()).rows[0]!.at(-2),
      'CAD 17.50',
      'the return did not come back at the cost it left at',
    );
    await o.press('Confirm Put back in stock');
    assert.match(await o.text(), /Put back in stock complete\./u);
    // No replacement is wanted: closing the order drops what is owed.
    await ownList(o, 'Sales orders');
    await o.open('Order 1');
    await move(o, 'Close');
    // CREDIT-PART-1: the invoice line is credited, not the payment undone
    // and the invoice voided. The invoice is paid, so the credit is the
    // customer's, and it is paid back from the credit.
    // PLACE FOR RETURN-PART-1 slice 3: a confirmed return offers this credit
    // with its lines and amounts filled in; here they are typed.
    await ownList(o, 'Credit notes');
    await o.press('New');
    await o.fill('Name', 'Kits back');
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', companyToday());
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.choose('Invoice', 'first', 'Order 1, first shipment');
    await o.fill('Line 1 item', ITEM);
    await o.fill('Line 1 amount', '35');
    await o.choose(
      'Line 1 invoice line',
      'returned',
      'Seal kit to be returned',
    );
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

    // The books: 9 on hand, 7 of them at 2.50 and 2 at 3.10.
    assert.deepEqual(await stockOf(o, ITEM), {
      onHand: '9',
      owed: '0',
      value: 'CAD 23.70',
    });
    assert.deepEqual(await trialBalance(o), [
      ['1010', 'Bank', '0.00', '35.00'],
      ['1050', 'Undeposited funds', '35.00', '0.00'],
      ['1100', 'Accounts receivable', '15.00', '0.00'],
      ['1200', 'Inventory', '23.70', '0.00'],
      ['2400', 'Accrued liabilities', '0.00', '33.00'],
      ['4000', 'Revenue', '0.00', '15.00'],
      ['5000', 'Cost of sales', '9.30', '0.00'],
    ]);
    assert.deepEqual(await stockMovements(f), [
      { record: first, quantity: '7', value: '17.5' },
      { record: part, quantity: '-7', value: '-17.5' },
      { record: second, quantity: '5', value: '15.5' },
      { record: rest, quantity: '-3', value: '-9.3' },
      { record: back, quantity: '7', value: '17.5' },
    ]);
    assert.deepEqual(await netByRole(f), {
      accrued_liability: '-3300',
      cash: '-3500',
      cost_of_sales: '930',
      inventory_asset: '2370',
      receivable: '1500',
      revenue: '-1500',
      undeposited_funds: '3500',
    });
    assert.deepEqual(
      [
        await clickedDocument(f, TYPES.invoice, billOne),
        await clickedDocument(f, TYPES.invoice, billTwo),
        await clickedDocument(f, TYPES.payment, payment),
        await clickedDocument(f, TYPES.credit, credit),
        await clickedDocument(f, TYPES.creditRefund, refund),
      ],
      [
        { state: 'settled', number: 'INV-000001', balance: '0' },
        { state: 'open', number: 'INV-000002', balance: '15' },
        { state: 'settled', number: 'RCPT-000001', balance: '0' },
        { state: 'settled', number: 'CN-000001', balance: '0' },
        { state: 'settled', number: 'CRF-000001', balance: '0' },
      ],
    );
    mark('books and stock agree');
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
    [`Line 1 · ${ITEM} · ${left} left to take`]: quantity,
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

/**
 * PLACE FOR BILL-TAKEN-1 / PRICED-SUPPLY-1: billing exactly what a slip took.
 * Until it joins, "Bill lines" bills the whole order whatever was shipped, so
 * the invoice of one shipment is typed by hand (gap table, row D3).
 */
async function billShipment(
  { o }: Shop,
  name: string,
  amount: string,
  /** The line's own words, by which a credit's picker finds it. */
  words = ITEM,
) {
  await ownList(o, 'Customer invoices');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Customer', 'Customer', 'Customer A');
  await o.fill('Line 1 item', words);
  await o.fill('Line 1 amount', amount);
  await o.press('Save draft');
  const record = o.record();
  const { rows } = await issue(o);
  assert.deepEqual(
    rows.map((row) => [row[0], row.at(-2), row.at(-1)]),
    [
      ['1100 Accounts receivable', amount + '.00', ''],
      ['4000 Revenue', '', amount + '.00'],
    ],
  );
  return record;
}
