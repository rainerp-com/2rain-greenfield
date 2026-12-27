// postgres-suite: postgres-715 (estimate 510 s)
/**
 * BATCH-277: KIND-COUNT-1 beside MOVE-IN-BOOKS-1 and PICK-LIST-1, where some of
 * a kind are asked for and nobody said which. Goods of the same item on the
 * list of the day say that Take may be refused; a transfer is refused with that
 * reason; and a machine that is given to another shop leaves nobody refused,
 * but the hire that is now short is named. Machines are a test case only.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { PickSheetView } from '../../apps/web/src/daily-stock.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  keptElsewhere,
  LOST_AND_MOVED,
} from '../helpers/batch-277-kind-steps.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { SHOPS } from '../helpers/kind-count-steps.js';
import { FROM, kindYard, TO } from '../helpers/kind-count-world.js';
import { LOSS } from '../helpers/lost-of-several-steps.js';
import { entity, N, withProofWorld } from '../helpers/proof-world.js';
import { ORDER, PUMP } from '../helpers/several-units-steps.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

test(
  'BATCH-277: asked for by kind, the goods on the list and a transfer',
  { timeout: 900_000 },
  (t) =>
    withProofWorld('batch-277-kind-places', LOST_AND_MOVED, async (w) => {
      const y = await kindYard(w);
      const { runtime } = w.app;
      const { tenantId, environmentId } = runtime.identity;
      const scope = { tenantId, environmentId };
      await openDailyStock(w.pool, scope, ['pickList']);
      await managerIsOwner({ app: w.app } as never, w.pool, scope);
      const { dailyStock } = runtime;
      const as = <T>(work: (view: never) => Promise<T>) =>
        runtime.entry.run(manager, (view) => work(view as never));
      assert.equal(
        await as((view) =>
          dailyStock.setPart(view, {
            company: COMPANY,
            part: 'pickList',
            itemId: null,
            on: true,
          }),
        ),
        null,
      );
      assert.equal(
        await as((view) =>
          dailyStock.sheet.setSource(
            view,
            COMPANY,
            {
              entityId: entity(ORDER),
              stages: [`${N}state.${ORDER}_agreed`],
              dayField: null,
              unitPlaces: {},
            },
            true,
          ),
        ),
        null,
      );
      /** Goods on the list of the day: [what, how many, how many there]. */
      const goods = async () => {
        const read = await as((view) =>
          dailyStock.sheet.sheet(view, COMPANY, {
            from: FROM.slice(0, 10),
            to: FROM.slice(0, 10),
            undated: true,
            place: null,
          }),
        );
        assert.ok(!('withheld' in read), JSON.stringify(read));
        return (read as PickSheetView).groups.flatMap((group) =>
          group.items.map((item) => [item.what, item.needed, item.there]),
        );
      };

      const sale = await y.order(await w.party('Sale'));
      await w.create(
        LOSS,
        {
          line_number: '1',
          what: 'One pump',
          quantity: '1',
          unit: 'EA',
          charge: '10',
        },
        { parent: sale.id, product: y.item, location: y.depot },
      );
      await sale.move('agree');
      const alder = await y.lineOf('Alder');

      await t.test('the list of the day says so at the item', async () => {
        const [[before, needed, there]] = (await goods()) as [string[]];
        assert.doesNotMatch(before!, /asked for by kind/u);
        assert.deepEqual([needed, there], ['1', '3']);
        assert.equal(await alder.asks.hold('3'), 'succeeded');
        assert.equal(await alder.asks.confirm(), 'succeeded');
        assert.deepEqual(await goods(), [
          [
            `${before!}, some are asked for by kind, so Take may be refused`,
            '1',
            '3',
          ],
        ]);
      });

      await t.test('a transfer is refused, and says why', async () => {
        const said = await y.slip('1');
        assert.match(
          said,
          /asks for things of this kind without saying which ones/u,
        );
        assert.equal(await y.pieces(), '3/0');
        assert.equal(await y.short(y.kind), null);
      });
    }),
);

test(
  'BATCH-277: a machine given to another shop, and who is short',
  { timeout: 900_000 },
  () =>
    withProofWorld(
      'batch-277-kind-shops',
      [...LOST_AND_MOVED, ...SHOPS],
      async (w) => {
        const y = await kindYard(w);
        const [p1, p2] = y.pumps as [string, string, string];
        for (const pump of y.pumps) await w.edit(PUMP, pump, { shop: 'North' });
        const alder = await y.lineOf('Alder', FROM, TO, 'North');
        assert.equal(await alder.asks.hold('2'), 'succeeded');
        assert.equal(await alder.asks.confirm(), 'succeeded');
        // One is free: it goes to the South in the books, then on its record.
        assert.equal(await y.free(FROM, TO, undefined, alder.unit.line), 1);
        const yard = await w.create('location', {
          code: 'SOUTH',
          name: 'South yard',
          type: `${N}option.warehouse`,
        });
        await transfer(w, y, yard);
        const south = async (pump: string) => {
          assert.equal(await keptElsewhere(w, pump, yard), 'succeeded');
          await w.edit(PUMP, pump, { shop: 'South' });
        };
        await south(p2);
        assert.equal(await y.short(y.kind), null);
        // A second one, which the hire needs. Its stock stays: refused for it.
        assert.match(
          await y.slip('1'),
          /asks for things of this kind without saying which ones/u,
        );
        assert.match(
          await keptElsewhere(w, p1, yard),
          /Its stock still stands at the old place/u,
        );
        // Its shop alone is a word on its record: made, and the hire is named.
        await w.edit(PUMP, p1, { shop: 'South' });
        assert.deepEqual(
          (await y.short(y.kind))?.lines.map((one) => [
            one.by.recordId,
            one.missing,
          ]),
          [[alder.unit.line, 1]],
        );
      },
    ),
);

/** One piece from the depot to another yard. */
async function transfer(
  w: Parameters<Parameters<typeof withProofWorld>[2]>[0],
  y: Awaited<ReturnType<typeof kindYard>>,
  to: string,
) {
  const recordId = randomUUID();
  const stamp = new Date().toISOString();
  await w.world.create(
    'inventory_transaction',
    {
      actor_id: 'batch-277',
      recorded_at: stamp,
      source_id: recordId,
      source_type: 'inventoryTransaction',
      state: `${N}option.inventory_transaction_state_draft`,
      effective_at: stamp,
      reason_code: 'MOVE',
      reason_narrative: 'To the South',
      type: `${N}option.inventory_transaction_type_transfer`,
    },
    {},
    recordId,
  );
  await w.world.create(
    'inventory_transaction_line',
    {
      from_location_id: y.depot,
      to_location_id: to,
      item_id: y.item,
      line_number: '1',
      quantity: '1',
      unit_id: 'EA',
    },
    { transaction: recordId },
  );
  await w.press('inventory_transaction_post', {
    recordId,
    expectedRevision: await w.revision('inventory_transaction', recordId),
  });
}
