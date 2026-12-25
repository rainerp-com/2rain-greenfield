// postgres-suite: postgres-351 (estimate 192 s)
/**
 * MAKE-STOCK-1: a finished unit goes into the company's own fleet by the unit
 * record that exists already ("Bookings that move stock"): the record carries
 * the serial number as its name and points at the item. The unit is handed over
 * and comes back at the cost it was made for; nothing is posted, and nothing is
 * decided about a fixed asset. While it is out, its finish is not undone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  draftStockedBooking,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  finishBase,
  finishChange,
  finishWorld,
} from '../helpers/finish-world.js';
import { changed, ns } from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MAKE-STOCK-1: a finished unit goes into the own fleet with its serial and cost',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'stock-finish-fleet',
      async ({ connection, pool }) => {
        const base = finishBase();
        const making = changed(base, finishChange(base));
        const booking = draftStockedBooking(making, 'Visit', {
          record: 'Equipment',
          itemLink: 'Stock item',
          homeLink: 'Available at',
          outLink: 'Out at',
        });
        assert.ok(booking);
        const w = await finishWorld(
          'stock-finish-fleet',
          connection,
          pool,
          changed(making, booking as CustomizationPatch),
        );
        try {
          const [tenantId, environmentId] = w.scope as [string, string];
          const scope = { tenantId, environmentId };
          await switchStockTracking(
            pool,
            scope,
            await seatStaffAccount(pool, scope, 'staff-owner'),
            COMPANY,
          );
          const set = await w.item('SET');
          const frame = await w.item('FRAME', {
            tracking: `${ns}option.item_tracking_unit`,
          });
          await w.shelf([[set, '5', '80']]);
          const made = async (name: string, serial: string) => {
            const job = await w.making(name, frame, '1', [[set, '1']]);
            await w.take(job.recordId);
            await w.outsideBill(job.recordId, '45');
            const finish = await w.finished(job.recordId, frame, '1', {
              serial,
            });
            await w.putIn(finish);
            return finish;
          };
          const finish = await made('Job 1', 'SN-1');
          assert.deepEqual(await w.held(frame), ['1', '125.00']);

          const u = await unitStockWorld(w.world as never, pool, {
            role: 'equipment',
            values: {},
          });
          const out = await w.place('OUT');
          const { recordId: unit } = await w.world.create(
            'custom_equipment',
            { name: 'SN-1' },
            { stock_item: frame, available_at: w.main, out_at: out },
          );
          const books = await w.ledger();
          const visit = await u.confirmedVisit(unit);
          const gone = await visit.handOver();
          assert.deepEqual(
            [await u.onHand(w.main, frame), await u.onHand(out, frame)],
            [0, 1],
          );
          assert.deepEqual(await w.held(frame), ['1', '125.00']);
          assert.deepEqual(await w.ledger(), books, 'a hand-over posted');

          // The serial number is not on the shelf it was put on.
          await assert.rejects(
            w.undone(finish, '1').then(w.takeOut),
            /Goods of this item were moved to another place after these were finished/u,
          );
          assert.deepEqual(await w.held(frame), ['1', '125.00']);

          await visit.giveBack(gone.revision);
          await w.takeOut(await w.undone(finish, '1'));
          assert.deepEqual(await w.held(frame), ['0', '0.00']);
          assert.deepEqual(await w.reconciled(), EVEN);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
