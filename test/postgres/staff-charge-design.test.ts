// postgres-suite: postgres-91 (estimate 295 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { chargeSourceInitial } from '../helpers/builder-incoming-match.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  authorizeChargeSource,
  publishChargeDesign,
  receiptLineRead,
} from '../helpers/staff-charge-design.js';
import { staffBillingCommands } from '../helpers/staff-issued-invoice.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { storePostedReceipt } from '../helpers/staff-stored-receipt.js';

test('a signed-in owner publishes a charge draft linked to a request and posted receipt without posting a bill', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      await authorizeChargeSource(f, session);
      const { handle, pool } = session;
      const ids = await storePostedReceipt(f, handle);
      const { ledger, table, link, scope, live } = await staffBillingCommands(
        f,
        handle,
      );
      const before = await ledger();
      assert.ok(before.length, 'missing posted receipt journal');
      await publishChargeDesign(f, session);
      const { create } = await staffStockCommands(f, handle);
      const charge = 'custom_cost_check';
      const line = charge + '_lines';
      const account = await create('party', {
        number: 'S-02',
        name: 'Supplier B',
      });
      const parent = await create(
        charge,
        { name: 'First delivery', currency: 'CAD' },
        { account },
      );
      const row = await create(
        line,
        {
          line_number: '1',
          item: 'First batch',
          billed: '5',
          unit: 'EA',
          price: '5',
          amount: '25',
        },
        { parent, request: ids.orderLine, delivery: ids.deliveryLine },
      );
      const column = (name: string) =>
        physicalNameFor('column', 'northstar.app:field.' + charge + '_' + name);
      const headers = await pool.query(
        `SELECT record_id AS id, ${link(charge + '_account')} AS account, ${column('currency')} AS currency
           FROM ${table(charge)} WHERE ${live}`,
        scope,
      );
      assert.deepEqual(
        headers.rows,
        [{ id: parent, account, currency: 'CAD' }],
        'wrong stored charge account or currency',
      );
      const lines = await pool.query(
        `SELECT record_id AS id, ${link(line + '_parent')} AS parent,
           ${link(line + '_request')} AS request, ${link(line + '_delivery')} AS delivery,
           trim_scale(${column('lines_billed')})::text AS billed, ${column('lines_unit')} AS unit,
           trim_scale(${column('lines_price')})::text AS price, trim_scale(${column('lines_amount')})::text AS amount
         FROM ${table(line)} WHERE ${live}`,
        scope,
      );
      assert.deepEqual(
        lines.rows,
        [
          {
            id: row,
            parent,
            request: ids.orderLine,
            delivery: ids.deliveryLine,
            billed: '5',
            unit: 'EA',
            price: '5',
            amount: '25',
          },
        ],
        'stored charge lost its source lines or entered amounts',
      );
      assert.deepEqual(
        await ledger(),
        before,
        'publishing or saving a charge draft changed the journal',
      );
    },
    {
      drafts: true,
      initial: {
        ...chargeSourceInitial(),
        excludePermissions: [receiptLineRead],
      },
    },
  );
});
