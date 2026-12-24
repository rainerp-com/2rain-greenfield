// postgres-suite: postgres-357 (estimate 200 s)
/**
 * READ-SCOPE-1 by clicking, in a real browser on the running application: a
 * technician goes through machines and jobs and never meets the purchase
 * price or another person's job; the pages say what is left out and why.
 */
import test from 'node:test';

import {
  technicianClicks,
  technicianShop,
} from '../helpers/role-reads-clicks.js';

test('a technician clicks through machines, visits and jobs', async () => {
  const shop = await technicianShop();
  try {
    await technicianClicks(shop);
  } finally {
    await shop.end();
  }
});
