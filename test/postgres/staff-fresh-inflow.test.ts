// postgres-suite: postgres-89 (estimate 975 s)
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffFreshInflow } from '../helpers/staff-fresh-inflow.js';

test('a signed-in owner publishes an unpriced receipt and staff receive five units once', async () => {
  await withStaffBrowser(staffFreshInflow, { drafts: true });
});

test('a signed-in receipt matches its source header and item and reserves only the original line quantity', async () => {
  await withStaffBrowser((f) => staffFreshInflow(f, true), { drafts: true });
});

test('a signed-in owner prices a receipt against open supply and freezes its reviewed value once', async () => {
  await withStaffBrowser((f) => staffFreshInflow(f, 'priced'), {
    drafts: true,
  });
});
