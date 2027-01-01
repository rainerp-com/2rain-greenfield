/** A piece that became own equipment before its company began, or ended, to
 * follow its item, on its way back into stock. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../../test/agent/agent-world.js';
import {
  BATCHES,
  followedWorld,
  PIECES,
} from '../../test/helpers/followed-world.js';
import {
  ownEquipmentWorld,
  UNIT,
} from '../../test/helpers/own-equipment-world.js';
import { ns } from '../../test/helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../../test/helpers/postgres.js';
import { seatStaffAccount } from '../../test/helpers/stock-tracking-owner.js';
import { cured, note, under } from './lib.js';

test(
  'own equipment comes back into stock over both days',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres(
      'read-equipment',
      async ({ connection, pool }) => {
        const w = await ownEquipmentWorld('read-equipment', connection, pool);
        try {
          const [tenantId, environmentId] = w.scope as [string, string];
          const scope = { tenantId, environmentId };
          const follow = followedWorld(
            pool,
            scope,
            await seatStaffAccount(pool, scope, 'staff-owner'),
          );
          await follow.declare([
            [BATCHES, 'batch'],
            [PIECES, 'number'],
          ]);
          await follow.carry();
          await cured(pool, 'own_equipment_plan');
          const part = await w.item('PART');
          await w.shelf([[part, '9', '397']]);
          const out = await w.place('OUT');
          const ready = (
            await pool.query<{ d: string }>(
              "SELECT (now() AT TIME ZONE 'America/Edmonton')::date::text AS d",
            )
          ).rows[0]!.d;
          const own = async (name: string, item: string, serial: boolean) => {
            const job = await w.making(`Job ${name}`, item, '1', [[part, '1']]);
            await w.take(job.recordId);
            await w.putIn(
              await w.finished(
                job.recordId,
                item,
                '1',
                serial ? { serial: name } : {},
              ),
            );
            const { recordId } = await w.world.create(
              UNIT,
              { name },
              { stock_item: item, available_at: w.main, out_at: out },
            );
            const { seen } = await w.read('becomeEquipment', recordId, null);
            assert.ok(seen?.kind === 'ask', JSON.stringify(seen));
            const account = (
              seen.asks as readonly { id: string; value?: string }[]
            ).find(({ id }) => id === 'account')!.value!;
            await w.agreed('becomeEquipment', recordId, {
              months: '45',
              ready,
              account,
            });
            return recordId;
          };
          const back = async (unit: string) => {
            const { seen, done } = await w.read('backToStock', unit, {});
            if (seen?.kind !== 'review')
              return JSON.stringify(seen).slice(0, 400);
            const answer = await done();
            return answer?.kind === 'done'
              ? 'done'
              : JSON.stringify(answer).slice(0, 400);
          };
          await t.test('nothing began: it comes back as ever', async () => {
            const cart = await w.item('CART-0');
            assert.equal(await back(await own('C-0', cart, false)), 'done');
            assert.deepEqual(await under(pool, COMPANY, cart), { '-': 1 });
          });
          await t.test('over a start', async () => {
            const cart = await w.item('CART-1');
            const unit = await own('C-1', cart, false);
            await follow.begin(COMPANY, PIECES, cart);
            const said = await back(unit);
            note('equipment back over a start', said);
            assert.equal(said, 'done');
            assert.deepEqual(await under(pool, COMPANY, cart), { 'C-1': 1 });
          });
          await t.test('over an end', async () => {
            const cart = await w.item('CART-2', {
              tracking: `${ns}option.item_tracking_unit`,
            });
            const unit = await own('C-2', cart, true);
            await follow.begin(COMPANY, PIECES, cart).catch(() => undefined);
            await follow.end(COMPANY, PIECES, cart);
            const said = await back(unit);
            note('equipment back over an end', said);
            assert.equal(said, 'done');
            assert.deepEqual(await under(pool, COMPANY, cart), { '-': 1 });
          });
          assert.deepEqual(await w.reconciled(), [
            { difference: '0', first: null },
          ]);
        } finally {
          await w.runtime.close?.();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
