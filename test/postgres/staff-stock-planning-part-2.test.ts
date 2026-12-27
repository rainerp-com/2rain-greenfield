// postgres-suite: postgres-453 (estimate 292 s)
/**
 * CI-SPEED-1: part 2 of 2 of staff-stock-planning.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/staff-stock-planning-suite.ts.
 */
import '../helpers/use-orders-design.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withReceiptBooks } from '../helpers/builder-stock-books.js';
import { staffFulfilledSale } from '../helpers/staff-fulfilled-sale.js';
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import '../helpers/staff-stock-planning-suite.js';

// The test supplies the receipt binding, setup access and stock designations.
// The owner starts the books and creates the accounts. No outgoing document,
// grant for its actions, or outgoing stock route exists in the initial release.
test('a signed-in owner publishes a demand plan that posts and reverses its confirmed stock cost', async (t) => {
  const authored = withReceiptBooks(firstPartyAuthored);
  const initial = { authored, compiled: rentalApplication(authored, []) };
  await withStaffBrowser(
    async (f) => {
      await staffFulfilledSale(f, 'installed', 'Charge', t);
    },
    { drafts: true, initial },
  );
});
