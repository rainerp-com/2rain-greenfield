// postgres-suite: postgres-89 (estimate 210 s)
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffFreshInflow } from '../helpers/staff-fresh-inflow.js';

test('a signed-in owner publishes an unpriced receipt and staff receive five units once', async () => {
  await withStaffBrowser(staffFreshInflow, { drafts: true });
});
