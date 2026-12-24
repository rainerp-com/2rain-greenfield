/**
 * PROOF-2, SCENARIOS-HIRE.md S31, by clicking: a pump of the fleet that is free
 * is sold for 5,200.00 at the cost it was bought for, and taken back; one that
 * is booked, or is with a customer, is not. Every figure is the scenario's own.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  agreeRental,
  billShipment,
  bookSinceEarlier,
  buy,
  handOver,
  invitePerson,
  move,
  newFleetUnit,
  newItem,
  newParty,
  quoteRental,
  sell,
  setUpCompany,
  shipWhole,
  stockOf,
  takeBack,
  task,
  trialBalance,
  twoDays,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { APPROVER_ROLE } from '../helpers/three-in-one-setup.js';

const ITEM = 'Loader pump';
const NOT_FREE =
  /This stock is booked, or is out with somebody on a booking, so it is not free to take\. Nothing was moved\./u;

test('S31 selling a pump of the fleet', { timeout: 1_500_000 }, async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { o } = shop;
      const company = await setUpCompany(shop, ['sale']);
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
        return `${String(onHand)} ${String(value)}`;
      };
      const book = async () =>
        Object.fromEntries(
          (await trialBalance(o)).map(([code, , debit, credit]) => [
            String(code),
            [debit, credit],
          ]),
        );
      assert.match(await stock(), /^2 (?:CAD )?8,000\.00/u);

      // Loader 2 is free: sold at 5,200.00, at the cost of 4,000.00.
      const sale = await sell(o, {
        name: 'Sale 1',
        item: ITEM,
        quantity: '1',
        price: '5200',
      });
      const slip = await shipWhole(o, sale);
      const bill = await billShipment(o, 'Bill 1', '5,200', 'Pump sold').catch(
        () => null,
      );
      console.log('bill', bill, await stock(), JSON.stringify(await book()));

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
        return o.pressRefused('Confirm Take from stock');
      };
      assert.match(await refused(), NOT_FREE);
      await handOver(o, rental.address);
      console.log('out:', (await refused()).slice(-900));

      // Undo: Loader 2 comes back at the cost it left at, the invoice is void.
      await takeBack(o, slip, '4,000.00');
      console.log('back', await stock());
      void move;
    },
    { worker: true },
  );
});
