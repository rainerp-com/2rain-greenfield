// postgres-suite: postgres-358 (estimate 420 s)
/**
 * PROOF-2, SCENARIOS-HIRE.md S31, by clicking: a pump of the fleet that is free
 * is sold for 5,200.00 at the cost it was bought for, and taken back; one that
 * is booked, or is with a customer, is not. Every figure is the scenario's own.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  agreeRental,
  bookSinceEarlier,
  buy,
  handOver,
  invitePerson,
  issue,
  move,
  newFleetUnit,
  newItem,
  newParty,
  ownList,
  quoteRental,
  sell,
  setUpCompany,
  shipWhole,
  stockOf,
  task,
  trialBalance,
  twoDays,
  withThreeInOne,
  type Shop,
} from '../helpers/three-in-one.js';
import { companyToday } from '../helpers/owner-clicks-journey.js';
import { APPROVER_ROLE } from '../helpers/three-in-one-setup.js';

const ITEM = 'Loader pump';
const NOT_FREE =
  /This stock is booked, or is out with somebody on a booking, so it is not free to take\. Nothing was moved\./u;

/** An amount without its currency and its thousands' commas. */
const plain = (value: unknown) => String(value).replace(/CAD |,/gu, '');

test('S31 selling a pump of the fleet', { timeout: 1_500_000 }, async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { o } = shop;
      const company = await setUpCompany(shop, ['sale', 'saleBack']);
      await newItem(o, { sku: 'PUMP', name: ITEM });
      for (const [number, name] of [
        ['S-01', 'Supplier A'],
        ['C-01', 'Customer A'],
      ] as const)
        await newParty(o, number, name);
      await buy(o, { name: 'Lot 1', item: ITEM, quantity: '2', cost: '4000' });
      await newFleetUnit(o, 'Loader 1', ITEM);
      await newFleetUnit(o, 'Loader 2', ITEM, true);
      const stock = async () => {
        const { onHand, value } = await stockOf(o, ITEM);
        return `${String(onHand)} ${plain(value)}`;
      };
      /** What the books hold on an account, as the trial balance shows it. */
      const held = async (code: string) => {
        const row = (await trialBalance(o)).find(([one]) => one === code);
        const amount = (cell: unknown) => Number(plain(cell)) || 0;
        return amount(row?.[2]) - amount(row?.[3]);
      };
      assert.equal(await stock(), '2 8000.00');

      // Loader 2 is free: sold at 5,200.00, at the cost of 4,000.00.
      const sale = await sell(o, {
        name: 'Sale 1',
        item: ITEM,
        quantity: '1',
        price: '5200',
      });
      const slip = await shipWhole(o, sale);
      assert.equal(await stock(), '1 4000.00');
      const { address: bill, total } = await typedInvoice(shop, '5200');
      assert.equal(total, '5200.00');
      // Sold for 5,200.00 at a cost of 4,000.00: 1,200.00 is earned.
      assert.deepEqual([await held('4000'), await held('5000')], [-5200, 4000]);

      // Loader 1 is booked and then out: a sale takes neither.
      const agreed = twoDays();
      const rental = {
        name: 'Rental 1',
        address: await quoteRental(o, 'Rental 1', agreed),
      };
      const approver = await invitePerson(shop, {
        name: 'Alex Approver',
        role: APPROVER_ROLE.name,
        company,
      });
      await approver.home();
      await agreeRental(o, approver, rental);
      await bookSinceEarlier(shop, 'Loader 1', rental.address, agreed[1]);
      const second = await sell(o, {
        name: 'Sale 2',
        item: ITEM,
        quantity: '1',
        price: '5200',
      });
      const refused = async () => {
        await o.visit(second);
        const waiting = await o.text();
        if (!waiting.includes('Open order lines slip'))
          await task(o, 'Take order lines from stock');
        await o.press('Open order lines slip');
        await o.press('Take from stock');
        const said = await o.pressRefused('Confirm Take from stock');
        await o.home();
        return said;
      };
      assert.match(await refused(), NOT_FREE);
      await handOver(o, rental.address);
      // Out with a customer it is not at the depot at all.
      assert.match(
        await refused(),
        /There is not enough of an item at its location for this quantity, so nothing was taken from stock\./u,
      );
      assert.equal(await stock(), '1 4000.00');

      // Undo: Loader 2 comes back at the cost it left at, the invoice is void.
      await o.visit(slip);
      await task(o, 'Prepare return');
      await o.press('Open return');
      await o.press('Put back in stock');
      assert.equal(plain((await o.preview()).rows[0]!.at(-2)), '4000.00');
      await o.press('Confirm Put back in stock');
      await o.visit(bill);
      await move(o, 'Void');
      assert.equal(await stock(), '2 8000.00');
      assert.deepEqual([await held('4000'), await held('5000')], [0, 0]);
    },
    { worker: true },
  );
});

/** The invoice of what was sold, typed and issued. */
async function typedInvoice({ o }: Shop, amount: string) {
  await ownList(o, 'Customer invoices');
  await o.press('New');
  await o.fill('Name', 'Bill 1');
  await o.fill('Currency', 'CAD');
  await o.fill('Document date', companyToday());
  await o.choose('Customer', 'Customer', 'Customer A');
  await o.fill('Line 1 item', 'Pump sold');
  await o.fill('Line 1 amount', amount);
  await o.press('Save draft');
  const address = o.address();
  const { rows } = await issue(o);
  return { address, total: plain(rows[0]!.at(-2)) };
}
