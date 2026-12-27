// postgres-suite: postgres-480 (estimate 275 s)
/**
 * COMBINED-BUSINESS-1, operating shard: on the combined rental, repair and
 * distribution application the owner makes the "Rental desk" staff role that
 * holds the quote's approve right, in Customize: draft, an independent
 * approval and go-live; then gives it to the manager by a signed staff
 * decision. combined-business-rental-approval starts from this role and names
 * it as the approver (together the two go-lives ran up to the limit of one
 * test on GitHub).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import {
  publishChange,
  RENTAL_DESK,
  rentalOrder,
} from '../helpers/combined-business-rental.js';
import {
  combinedBatches,
  withCombinedBusiness,
} from '../helpers/combined-business-world.js';
import { withStaffOwner } from '../helpers/staff-role-assignment.js';

test(
  'the combined business publishes the role that approves its rental quotes',
  { timeout: 470_000 },
  async () => {
    const at = combinedBatches().length;
    await withCombinedBusiness(
      'combined-rental-role',
      { from: at, to: at },
      async (w) => {
        const { order, move, viewAs } = await rentalOrder(w);
        await publishChange(w, RENTAL_DESK);
        const [tenantId, environmentId, managerId] = await viewAs(
          'manager',
          async (view) => [view.tenantId, view.environmentId, view.principalId],
        );
        const admin = new pg.Pool({ ...w.database.connection, max: 2 });
        try {
          await withStaffOwner(
            admin,
            w.database.connection,
            { tenantId, environmentId },
            async ({ account, give }) =>
              give(await account('Mo Manager', managerId), 'Rental desk'),
          );
        } finally {
          await admin.end();
        }
        // The role alone approves nothing: the quote still asks.
        await assert.rejects(
          move('approve', order),
          /This action needs an approval of the current version of the record\./u,
        );
      },
    );
  },
);
