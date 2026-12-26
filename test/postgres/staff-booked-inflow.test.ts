// postgres-suite: postgres-134 (estimate 493 s)
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffFreshInflow } from '../helpers/staff-fresh-inflow.js';

test('a signed-in owner publishes the first accounting receipt and staff book its inventory and clearing once', async () => {
  await withStaffBrowser((f) => staffFreshInflow(f, 'booked'), {
    drafts: true,
  });
});
