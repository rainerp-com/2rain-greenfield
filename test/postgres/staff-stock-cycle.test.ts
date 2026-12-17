// postgres-suite: postgres-92 (estimate 720 s)
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffFulfilledSale } from '../helpers/staff-fulfilled-sale.js';

test('a signed-in owner publishes both sides and sells stock from their own receipt', async (t) => {
  await withStaffBrowser(
    (f) => staffFulfilledSale(f, 'ownerWithStarter', 'Quote', t),
    {
      drafts: true,
    },
  );
});
