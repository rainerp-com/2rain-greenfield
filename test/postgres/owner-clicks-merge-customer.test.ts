// postgres-suite: postgres-222 (estimate 170 s)
/**
 * MERGE-RECORDS-1, clicked: one customer was entered twice. While the
 * duplicate has an open order, an unpaid invoice or unused money, the merge is
 * refused and names them; once everything is settled it goes through, the paid
 * invoice keeps the name it was issued to, and no balance moves.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyTo,
  issue,
  issueDraftInvoice,
  money,
  move,
  newItem,
  newParty,
  ownList,
  sell,
  setUpCompany,
  task,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';

test('a customer is merged only when nothing is owed or open under it', async (t) => {
  await withThreeInOne(t, async (shop) => {
    const { o, mark } = shop;
    await setUpCompany(shop, []);
    await newItem(o, { sku: 'KIT-1', name: 'Seal kit' });
    await newParty(o, 'C-01', 'Customer A');
    const duplicate = o.address();
    await newParty(o, 'C-02', 'Customer Alpha');
    const order = await sell(o, {
      name: 'Order 1',
      item: 'Seal kit',
      quantity: '7',
      price: '5',
    });
    await task(o, 'Bill lines');
    const invoice = await issueDraftInvoice(o, 'Customer A');
    mark('sold and billed');

    const look = async () => {
      await o.sidebar('Customers and suppliers');
      await o.open('Customer A');
      await o.press('Merge duplicate');
      await o.fill('Search by name or code', 'Alpha');
      await o.press('Search');
      await o.open('Customer Alpha');
      return o.text();
    };
    const unpaid = await look();
    assert.match(unpaid, /cannot be merged yet/u);
    assert.match(
      unpaid,
      new RegExp('Customer invoices: .*' + invoice.number, 'u'),
    );
    assert.match(unpaid, /Sales orders: Order 1/u);

    const payment = await money(o, 'Customer payments', {
      name: 'Transfer 1',
      customer: 'Customer A',
      amount: '35',
    });
    assert.ok(payment);
    await issue(o);
    // Money received and not used yet is a balance too.
    const paymentPage = o.address();
    const unused = await look();
    assert.match(unused, /Customer payments: /u);
    await o.visit(paymentPage);
    await applyTo(o, `${invoice.number} · CAD 35.00`, '35.00');
    await o.visit(order);
    await move(o, 'Close');
    mark('paid and closed');

    const before = await trialBalance(o);
    const preview = await look();
    assert.match(preview, /What happens/u, preview);
    await o.press('Merge');
    assert.match(await o.text(), /was merged into .*Customer Alpha/u);
    assert.deepEqual(await trialBalance(o), before);
    // The paid invoice still names the customer it was issued to.
    await ownList(o, 'Customer invoices');
    const listed = (await o.table()).rows.find((row) =>
      row.some((cell) => cell.includes(invoice.number)),
    );
    assert.ok(listed?.includes('Customer A'), JSON.stringify(listed));
    await o.visit(duplicate + '&archived=yes');
    assert.match(await o.text(), /Merged into .*Customer Alpha/u);
  });
});
