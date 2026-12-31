// postgres-suite: postgres-904 (estimate 200 s)
/**
 * PARTS-2-FOLLOWED: a piece is out on a booking while its company begins to
 * follow its item by number, and another while it ends. Each comes back under
 * the answer of the day it comes back.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { withBookedNumbers } from '../helpers/booked-number-world.js';
import {
  followedWorld,
  PIECES,
  restatedByHand,
  said,
} from '../helpers/followed-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { comesIn } from '../helpers/tracked-documents.js';

test(
  'PARTS-2-FOLLOWED: a booked piece comes back with a number after a start, without one after an end',
  { timeout: 900_000 },
  () =>
    withBookedNumbers('item-followed-booked', async (w) => {
      const { tenantId, environmentId } = w.line.app.runtime.identity;
      const scope = { tenantId, environmentId };
      const seat = await seatStaffAccount(w.pool, scope, 'staff-owner');
      await switchStockTracking(w.pool, scope, seat, COMPANY);
      const follow = followedWorld(w.pool, scope, seat);
      const stand = await w.pages.item('none', 'Stand');
      await comesIn(w.world, stand, w.yard, [['', '1']]);
      const unit = await w.tool('k-1', stand);
      const first = await w.book(unit, 'Friday');
      console.log('# STEP first handOver', JSON.stringify(await dump(w, stand))); await first.handOver().catch((e: any) => { console.log('# FAIL', JSON.stringify(e.details)); throw e; });
      assert.deepEqual(await w.held(stand), { '-@out': '1' });

      await follow.declare();
      await follow.carry();
      await restatedByHand(w.pool, stand, w.out, null, 'K-1');
      await follow.begin(COMPANY, PIECES, stand);
      assert.deepEqual(await w.held(stand), { 'K-1@out': '1' });
      console.log('# STEP first giveBack', JSON.stringify(await dump(w, stand))); await first.giveBack().catch((e: any) => { console.log('# FAIL', JSON.stringify(e.details)); throw e; });
      assert.deepEqual(await w.held(stand), { 'K-1': '1' });

      // Out under its number, and back after the company stopped to follow it.
      const second = await w.book(unit, 'Monday');
      console.log('# STEP second handOver', JSON.stringify(await dump(w, stand))); await second.handOver().catch((e: any) => { console.log('# FAIL', JSON.stringify(e.details)); throw e; });
      assert.deepEqual(await w.held(stand), { 'K-1@out': '1' });
      await restatedByHand(w.pool, stand, w.out, 'K-1', null);
      await follow.end(COMPANY, PIECES, stand);
      console.log('# STEP second giveBack', JSON.stringify(await dump(w, stand))); await second.giveBack().catch((e: any) => { console.log('# FAIL', JSON.stringify(e.details)); throw e; });
      assert.deepEqual(await w.held(stand), { '-': '1' });

      // A unit whose own record has no number is told so, and stays out.
      const third = await w.book(unit, 'Tuesday');
      console.log('# STEP third handOver', JSON.stringify(await dump(w, stand))); await third.handOver().catch((e: any) => { console.log('# FAIL', JSON.stringify(e.details)); throw e; });
      await restatedByHand(w.pool, stand, w.out, null, 'K-1');
      await follow.begin(COMPANY, PIECES, stand);
      const { rows } = await w.pool.query<{ tab: string; col: string }>(
        `SELECT v->>'physicalTableName' AS tab,c->>'physicalName' AS col
           FROM platform.active_release_pointers p,
                jsonb_array_elements(north_star_internal.inventory_stock_plan(p.tenant_id,p.environment_id,p.release_id)->'entities') v,
                jsonb_array_elements(v->'columns') c
          WHERE c->>'canonicalFieldId'='northstar.app:field.custom_tool_name'`,
      );
      await w.pool.query(
        `UPDATE north_star_module."${rows[0]!.tab}" SET "${rows[0]!.col}"=' ' WHERE record_id=$1`,
        [unit],
      );
      assert.match(await said(third.giveBack()), /booking\.stockNumberEmpty/u);
      assert.deepEqual(await w.held(stand), { 'K-1@out': '1' });
    }),
);
async function dump(w: any, item: string) {
  const { rows } = await w.pool.query("SELECT north_star_internal.inventory_stock_plan(tenant_id,environment_id,release_id) AS plan FROM platform.active_release_pointers LIMIT 1");
  const m = rows[0].plan.entities.find((e: any) => e.factStorage);
  const c = m.factStorage.fieldColumns;
  const n = m.columns.find((x: any) => x.canonicalFieldId?.endsWith('inventory_movement_tracking_number')).physicalName;
  return (await w.pool.query(`SELECT "${n}" AS n, CASE "${c.locationId}"::text WHEN $2 THEN 'yard' ELSE 'out' END AS at, "${c.quantityDelta}"::text AS q, "${c.effectiveAt}" AS eff, "${c.recordedAt}" AS rec FROM north_star_module."${m.physicalTableName}" WHERE "${c.itemId}"::text=$1 ORDER BY "${c.effectiveAt}"`, [item, w.yard])).rows.map((r: any) => Object.values(r).map((v: any) => v instanceof Date ? v.toISOString().slice(11) : String(v).slice(0, 5)).join(' '));
}
