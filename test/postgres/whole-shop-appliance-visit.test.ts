// postgres-suite: postgres-457 (estimate 420 s)
import test from 'node:test';
import { wall } from '../helpers/owner-clicks-contract.js';
import { newParty, task } from '../helpers/three-in-one.js';
import { SHOP_LIMIT, wholeShop } from '../helpers/whole-shops-run.js';
import { VISITS } from '../helpers/whole-shops.js';

/**
 * WHOLE-SHOPS-1, the visits of the appliance repair shop, in a file of their
 * own because one file with the job took over 900 s. A job cannot name its
 * visit (WHOLE-SHOPS-1-list.md), so nothing is lost between the two.
 */
test(
  'an owner alone sets up technicians and visits, and runs one visit',
  SHOP_LIMIT,
  async (t) => {
    await wholeShop(t, { designs: [VISITS] }, async ({ o, mark }) => {
      await newParty(o, 'C-01', 'Customer A');
      await o.sidebar('Technicians');
      await o.press('New');
      await o.fill('Name', 'Pat');
      await o.press('Save');
      // ---- The visit: Pat is booked, goes and comes back.
      const ends = wall(90);
      await o.sidebar('Visits');
      await o.press('New');
      await o.fill('Name', 'Visit 1');
      await o.fill('Currency', 'CAD');
      await o.fill('Customer', 'Customer A');
      await o.fill('Starts at', wall(0));
      await o.fill('Ends at', ends);
      await o.press('Save');
      await o.sidebar('Visits');
      await o.open('Visit 1');
      const visit = o.address();
      const from = wall(new Date().getSeconds() < 30 ? 1 : 2);
      await task(o, 'Hold Technicians', {
        Start: from,
        End: ends,
        'Which Technicians': 'Pat',
      });
      await task(o, 'Confirm Technicians');
      while (wall(0) < from)
        await new Promise((resolve) => setTimeout(resolve, 1000));
      await o.visit(visit);
      await task(o, 'Hand over Technicians');
      await task(o, 'Return Technicians');
      mark('visit');
    });
  },
);
