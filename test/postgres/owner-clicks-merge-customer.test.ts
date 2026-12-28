// postgres-suite: postgres-491 (estimate 270 s)
/**
 * MERGE-RECORDS-1, clicked: one customer was entered twice. While the
 * duplicate has an open order, an unpaid invoice or unused money, the merge is
 * refused and names them; once everything is settled it goes through, the paid
 * invoice keeps the name it was issued to, and no balance moves.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { placeButtons } from '../helpers/as-saved.js';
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
  await withThreeInOne(
    t,
    async (shop) => {
      const { o, mark } = shop;
      await setUpCompany(shop, []);
      await newItem(o, { sku: 'KIT-1', name: 'Seal kit' });
      await newParty(o, 'C-01', 'Customer A');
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
        await o.fill('Search The other record', 'Alpha');
        await o.press('Search');
        await o.fill('The other record', 'Customer Alpha (C-02)');
      };
      const refused = async () => {
        await look();
        return o.pressRefused('Review');
      };
      const unpaid = await refused();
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
      const unused = await refused();
      assert.match(unused, /Customer payments: /u);
      await o.visit(paymentPage);
      await applyTo(o, `${invoice.called} · CAD 35.00`, '35.00');
      await o.visit(order);
      await move(o, 'Close');
      mark('paid and closed');

      const before = await trialBalance(o);
      await look();
      await o.press('Review');
      const preview = await o.text();
      assert.match(preview, /What happens/u, preview);
      await o.press('Merge duplicate');
      assert.match(await o.text(), /was merged into .*Customer Alpha/u);
      await o.open('Customer A (C-01)');
      assert.match(await o.text(), /Merged into .*Customer Alpha/u);
      assert.deepEqual(await trialBalance(o), before);
      // The paid invoice still names the customer it was issued to.
      await ownList(o, 'Customer invoices');
      const listed = (await o.table()).rows.find((row) =>
        row.some((cell) => cell.includes(invoice.number)),
      );
      assert.ok(listed?.includes('Customer A'), JSON.stringify(listed));
    },
    { place: placeButtons(['party', 'mergeDuplicate']) },
  );
});
