// postgres-suite: postgres-269 (estimate 120 s)
/**
 * PART-FOR-JOB-1, review round 1: a unit that is booked is not free on the
 * shelf. Five are on hand and a booking holds one, so a record that needs five
 * is short of one: the same one its own Take is refused.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { orderedForRead } from '../../packages/postgres-provider/src/ordered-for-read.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import {
  changed,
  entity,
  orderingChange,
  withOrders,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { costedStockWork } from '../helpers/unit-stock-costs.js';
import {
  costedUnitStock,
  unitStockRelease,
  VISIT_LINES,
} from '../helpers/unit-stock-fixture.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

test(
  'PART-FOR-JOB-1: what a booking keeps back is not free for a record',
  { timeout: 900_000 },
  async () => {
    const stocked = costedUnitStock();
    const orders = withOrders(stocked.app);
    const ordering = changed(orders, orderingChange(orders, 'custom_visit'));
    const release = unitStockRelease({
      ...ordering,
      package: { ...(ordering.package as Json), provenance: 'firstParty' },
    } as never);
    await withAgentWorlds('part-for-record-booked', async (worlds) => {
      const world = await worlds.fresh('part-for-record-booked', release);
      const admin = new pg.Pool({ connectionString: world.databaseUrl });
      const login = new URL(world.databaseUrl);
      login.username = 'north_star_runtime';
      const reader = new pg.Pool({ connectionString: login.href, max: 4 });
      try {
        const u = await unitStockWorld(world, admin);
        const supplier = (
          await admin.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
          )
        ).rows[0]!.id;
        const work = costedStockWork({
          world,
          admin,
          supplier,
          take: stocked.take,
          back: stocked.back,
        });
        const [yard, out] = [await u.location('Yard'), await u.location('Out')];
        const item = await work.newItem();
        await work.receive(item, yard);
        await work.takeOut(item, yard, '15');
        await u.confirmedVisit(await u.unitOf(yard, out, item));

        const { recordId } = await world.create('custom_visit', {
          name: 'Parts',
        });
        await world.invoke(`${VISIT_LINES}_create`, {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [`${NS}:field.${VISIT_LINES}_line_number`]: '1',
            [`${NS}:field.${VISIT_LINES}_qty`]: '5',
          },
          relations: {
            [`${NS}:relation.${VISIT_LINES}_parent`]: recordId,
            [`${NS}:relation.${VISIT_LINES}_item`]: item,
            [`${NS}:relation.${VISIT_LINES}_take_from`]: yard,
          },
        });
        const gateway = world.runtime.queryGateway;
        const page = (hidden?: string) =>
          world.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view: RequestRuntimeView) =>
              withReadSnapshot(reader, () =>
                orderedForRead(
                  {
                    previewEligibility: (...asked) =>
                      gateway.previewEligibility(...asked),
                    invoke: (v, request) =>
                      (request as { queryId: string }).queryId === hidden
                        ? Promise.reject(new Error('denied'))
                        : gateway.invoke(v, request),
                  },
                  reader,
                ).forRecord(view, COMPANY, {
                  entityId: entity('custom_visit'),
                  recordId,
                }),
              ),
          );
        const supply = await page();
        assert.ok(supply?.status === 'ready', JSON.stringify(supply));
        assert.deepEqual(
          [supply.shelfRead, supply.lines.map((l) => [l.owed, l.toOrder])],
          [true, [['5', '1']]],
          'a booked unit is counted as free on the shelf',
        );
        // Who may not read the units is told no shelf at all.
        const blind = await page(`${NS}:query.custom_equipment_list`);
        assert.ok(blind?.status === 'ready', JSON.stringify(blind));
        assert.deepEqual(
          [blind.shelfRead, blind.lines.map((l) => l.toOrder)],
          [false, ['5']],
        );
        await assert.rejects(
          world.invoke('custom_visit_action_begin', {
            recordId,
            expectedRevision: (await world.read('custom_visit', recordId))
              .revision,
          }),
          { code: 'INVENTORY_STOCK_BOOKED' },
        );
      } finally {
        await reader.end();
        await admin.end();
        await (world as typeof world & { close(): Promise<void> }).close();
      }
    });
  },
);
