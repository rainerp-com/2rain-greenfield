// postgres-suite: postgres-480 (estimate 300 s)
/**
 * READ-SCOPE-1 by clicking, in a real browser on the running application: a
 * technician goes through machines and jobs and never meets the purchase
 * price or another person's job; the pages say what is left out and why.
 */
import test, { after } from 'node:test';

import {
  technicianClicks,
  technicianFiles,
  technicianShop,
} from '../helpers/role-reads-clicks.js';

let opened: ReturnType<typeof technicianShop> | undefined;
const shop = () => (opened ??= technicianShop());
after(async () => (await opened)?.end());

test('who may open files opens none of another person’s record, by its ID either', async () => {
  await technicianFiles(await shop());
});

test('a technician clicks through machines, visits and jobs', async () => {
  await technicianClicks(await shop());
});
